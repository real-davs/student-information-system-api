import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Guarded } from '../lib/record-access.js';
import type { ApplicationListItem } from './applications.list.js';
import type { Application } from './entities/application.entity.js';
import { toApplicant } from '../applicants/applicant.mapper.js';
import { AuditService } from '../audit-log/audit.service.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { applications } from '../database/schemas/applications/application.js';
import { applicationStatus, type ApplicationStatusEnum } from '../lib/enums/application-status.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { lockRow, notDeleted } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import {
  defined,
  type Patch,
  hasChanges,
  isUniqueViolation,
  rejectReferenced,
} from '../lib/utils.js';
import { toApplication } from './application.mapper.js';
import { requireDraft } from './require-draft.js';

type CreateApplicationInput = Pick<
  Application,
  'applicantId' | 'intakeSchoolYear' | 'lastCompletedStep' | 'consent'
>;

type UpdateApplicationInput = Patch<Omit<CreateApplicationInput, 'applicantId'>> & { id: string };

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

const rejectDuplicateYear = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException('There is already an application for that school year.');
  }
  throw error;
};

const profileMissing = () =>
  new RuleViolation(ruleCode.ApplicantProfileMissing, 'Create your applicant profile first.');

/**
 * Locks the applicant's row, as deleting it does, so nothing new can be filed
 * under a soft-deleted profile.
 */
const requireLiveApplicant = async (tx: Transaction, applicantId: string) => {
  const profile = await lockRow(tx, applicants, applicantId);
  if (!profile || profile.deletedAt !== null) throw profileMissing();
};

@Injectable()
export class ApplicationsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private subject(id: string) {
    return { type: auditSubjectType.Application, id };
  }

  /** One page, of only `ownerId`'s applications when given. */
  async findAll(
    window: ListWindow<'applicant'>,
    ownerId?: string,
  ): Promise<Page<ApplicationListItem>> {
    const where = and(ownerId ? eq(applicants.userId, ownerId) : undefined, window.where);
    const [rows, totals] = await Promise.all([
      this.database
        .select({
          application: getColumns(applications),
          applicant: getColumns(applicants),
        })
        .from(applications)
        .innerJoin(applicants, eq(applications.applicantId, applicants.id))
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database
        .select({ total: count() })
        .from(applications)
        .innerJoin(applicants, eq(applications.applicantId, applicants.id))
        .where(where),
    ]);

    return toPage(
      rows.map((row) => ({
        ...toApplication(row.application),
        ...(window.include.has('applicant') && {
          applicant: toApplicant(row.applicant),
        }),
      })),
      defined(totals[0]).total,
      window,
    );
  }

  /** The id of the user's applicant profile, if they have one. */
  async findApplicantId(userId: string): Promise<string | null> {
    const [row] = await this.database
      .select({ id: applicants.id })
      .from(applicants)
      .where(and(eq(applicants.userId, userId), notDeleted(applicants)))
      .limit(1);

    return row?.id ?? null;
  }

  /** Always a draft: only `submit()` moves it on. */
  async create({
    applicantId,
    intakeSchoolYear,
    lastCompletedStep,
    consent,
  }: CreateApplicationInput): Promise<Application> {
    try {
      return await this.database.transaction(async (tx) => {
        await requireLiveApplicant(tx, applicantId);

        const rows = await tx
          .insert(applications)
          .values({
            applicantId,
            intakeSchoolYear,
            status: applicationStatus.Draft,
            lastCompletedStep,
            consent,
            submittedAt: null,
          })
          .returning();
        const row = defined(rows[0]);
        await this.audit.record(tx, {
          subject: this.subject(row.id),
          event: auditEvent.Created,
          description: 'Created application',
          attributes: row,
        });

        return toApplication(row);
      });
    } catch (error) {
      return rejectDuplicateYear(error);
    }
  }

  async findById(id: string): Promise<Guarded<Application> | null> {
    const [row] = await this.database
      .select({
        application: getColumns(applications),
        ownerId: applicants.userId,
      })
      .from(applications)
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .where(eq(applications.id, id))
      .limit(1);

    return row
      ? {
          record: toApplication(row.application),
          access: {
            ownerId: row.ownerId,
            open: row.application.status === applicationStatus.Draft,
          },
        }
      : null;
  }

  async update(
    { id, intakeSchoolYear, lastCompletedStep, consent }: UpdateApplicationInput,
    { requireOpen }: WriteOptions,
  ): Promise<Application | null> {
    const changes = { intakeSchoolYear, lastCompletedStep, consent };

    try {
      return await this.database.transaction(async (tx) => {
        if (requireOpen) await requireDraft(tx, id);

        const where = eq(applications.id, id);
        const current = await lockRow(tx, applications, id);
        if (!current) return null;
        if (!hasChanges(changes)) return toApplication(current);

        const rows = await tx.update(applications).set(changes).where(where).returning();
        const row = defined(rows[0]);
        await this.audit.record(tx, {
          subject: this.subject(id),
          event: auditEvent.Updated,
          description: 'Updated application',
          old: current,
          attributes: row,
        });

        return toApplication(row);
      });
    } catch (error) {
      return rejectDuplicateYear(error);
    }
  }

  /**
   * Moves a draft with consent to `submitted`. It locks the applicant, then the
   * application, as profile edits and document writes do, so none of them can
   * commit after the submit having seen a draft.
   */
  async submit(id: string): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const where = eq(applications.id, id);
      const [owner] = await tx
        .select({ applicantId: applications.applicantId })
        .from(applications)
        .where(where);
      if (!owner) return null;

      await requireLiveApplicant(tx, owner.applicantId);
      const found = await lockRow(tx, applications, id);
      if (!found) return null;

      if (found.status !== applicationStatus.Draft) {
        throw new RuleViolation(
          ruleCode.ApplicationNotDraft,
          'The application is no longer a draft.',
        );
      }
      if (!found.consent) {
        throw new RuleViolation(ruleCode.ConsentRequired, 'Give consent before submitting.');
      }

      const rows = await tx
        .update(applications)
        .set({
          status: applicationStatus.Submitted,
          submittedAt: new Date(),
        })
        .where(where)
        .returning();
      const row = defined(rows[0]);
      await this.audit.record(tx, {
        subject: this.subject(id),
        event: auditEvent.Submitted,
        description: 'Submitted application',
        old: found,
        attributes: row,
      });

      return toApplication(row);
    });
  }

  /** For reviews: a draft hasn't been submitted, so it can't be reviewed. */
  async changeStatus(id: string, status: ApplicationStatusEnum): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const where = eq(applications.id, id);
      const found = await lockRow(tx, applications, id);
      if (!found) return null;

      if (found.status === applicationStatus.Draft) {
        throw new RuleViolation(
          ruleCode.ApplicationNotSubmitted,
          "The application hasn't been submitted.",
        );
      }

      const rows = await tx.update(applications).set({ status }).where(where).returning();
      const row = defined(rows[0]);
      await this.audit.record(tx, {
        subject: this.subject(id),
        event: auditEvent.Updated,
        description: 'Changed application status',
        old: found,
        attributes: row,
      });

      return toApplication(row);
    });
  }

  async delete(id: string, { requireOpen }: WriteOptions): Promise<boolean> {
    try {
      return await this.database.transaction(async (tx) => {
        if (requireOpen) await requireDraft(tx, id);

        const [row] = await tx.delete(applications).where(eq(applications.id, id)).returning();
        if (!row) return false;

        await this.audit.record(tx, {
          subject: this.subject(id),
          event: auditEvent.Deleted,
          description: 'Deleted application',
          old: row,
        });
        return true;
      });
    } catch (error) {
      return rejectReferenced("Delete the application's documents first.")(error);
    }
  }
}
