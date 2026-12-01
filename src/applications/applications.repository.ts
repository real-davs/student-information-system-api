import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Guarded } from '../lib/record-access.js';
import type { ApplicationDetail, ApplicationInclude } from './applications.list.js';
import type { Application } from './entities/application.entity.js';
import { toApplicant } from '../applicants/applicant.mapper.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { requireOfferedCourse, requireUsableCourse } from '../courses/course-reference.js';
import { toCourse } from '../courses/course.mapper.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../database/schemas/applications/application-document.js';
import { applications } from '../database/schemas/applications/application.js';
import { courses } from '../database/schemas/catalog/course.js';
import { applicationDocumentStatus } from '../lib/enums/application-document-status.js';
import { applicationStatus, type ApplicationStatusEnum } from '../lib/enums/application-status.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  duplicateMessage,
  forceDelete,
  lockRow,
  notDeleted,
  restore,
  softDelete,
} from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined, type Patch, hasChanges, isUniqueViolation } from '../lib/utils.js';
import { toApplication } from './application.mapper.js';
import { requireDraft } from './require-draft.js';

type CreateApplicationInput = Pick<
  Application,
  'applicantId' | 'courseId' | 'intakeSchoolYear' | 'lastCompletedStep' | 'createdBy'
>;

type UpdateApplicationInput = Patch<
  Pick<CreateApplicationInput, 'courseId' | 'intakeSchoolYear' | 'lastCompletedStep'>
> & { id: string };

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

/** Without `courses.view` (applicants), a deactivated course is left out. */
type CourseVisibility = { activeCoursesOnly: boolean };

type ListScope = CourseVisibility & {
  /** Only this user's applications, when given. */
  ownerId?: string | undefined;
};

type ShowOptions = CourseVisibility & { include: ReadonlySet<ApplicationInclude> };

type Row = typeof applications.$inferSelect;

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException(duplicateMessage('An application for that course and school year'));
  }
  throw error;
};

const profileMissing = () =>
  new RuleViolation(ruleCode.ApplicantProfileMissing, 'Create your applicant profile first.');

/**
 * Locks the applicant's row, as deleting it does, so nothing new can be filed
 * under a soft-deleted profile. Throws `missing()` for one that's gone.
 */
const requireLiveApplicant = async (
  tx: Transaction,
  applicantId: string,
  missing: () => Error = profileMissing,
) => {
  const profile = await lockRow(tx, applicants, applicantId);
  if (!profile || profile.deletedAt !== null) throw missing();
};

/** A live application, locked until the transaction ends. */
const lockLive = async (tx: Transaction, id: string): Promise<Row | undefined> => {
  const row = await lockRow(tx, applications, id);
  return row?.deletedAt === null ? row : undefined;
};

type DetailRow = {
  application: Row;
  applicant: typeof applicants.$inferSelect;
  course: typeof courses.$inferSelect;
  documentsCount: number;
  verifiedDocumentsCount: number;
};

/** An included record the caller couldn't read on its own is left out. */
const toDetail = (
  { application, applicant, course, documentsCount, verifiedDocumentsCount }: DetailRow,
  { include, activeCoursesOnly }: ShowOptions,
): ApplicationDetail => ({
  ...toApplication(application),
  documentsCount,
  verifiedDocumentsCount,
  ...(include.has('applicant') &&
    applicant.deletedAt === null && { applicant: toApplicant(applicant) }),
  ...(include.has('course') &&
    course.deletedAt === null &&
    !(activeCoursesOnly && course.deactivatedAt !== null) && { course: toCourse(course) }),
});

@Injectable()
export class ApplicationsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private record(
    tx: Transaction,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description' | 'old' | 'attributes'>,
  ) {
    return this.audit.record(tx, {
      ...entry,
      subject: { type: auditSubjectType.Application, id },
    });
  }

  /** Each application with its applicant, course and document counts. */
  private selectDetails() {
    // Live documents only: a soft-deleted one no longer counts.
    const ofApplication = and(
      eq(applicationDocuments.applicationId, applications.id),
      notDeleted(applicationDocuments),
    );

    return this.database
      .select({
        application: getColumns(applications),
        applicant: getColumns(applicants),
        course: getColumns(courses),
        documentsCount: this.database.$count(applicationDocuments, ofApplication),
        verifiedDocumentsCount: this.database.$count(
          applicationDocuments,
          and(ofApplication, eq(applicationDocuments.status, applicationDocumentStatus.Verified)),
        ),
      })
      .from(applications)
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .innerJoin(courses, eq(applications.courseId, courses.id));
  }

  /** One page. `window.where` hides soft-deleted applications unless asked for. */
  async findAll(
    window: ListWindow<ApplicationInclude>,
    { ownerId, activeCoursesOnly }: ListScope,
  ): Promise<Page<ApplicationDetail>> {
    const where = and(ownerId ? eq(applicants.userId, ownerId) : undefined, window.where);
    const [rows, totals] = await Promise.all([
      this.selectDetails()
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
      rows.map((row) => toDetail(row, { include: window.include, activeCoursesOnly })),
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

  /**
   * Always a draft: only `submit()` moves it on. The course must exist and be
   * active. `namedApplicant` is a registrar's: a missing profile is then a 404.
   */
  async create(
    {
      applicantId,
      courseId,
      intakeSchoolYear,
      lastCompletedStep,
      createdBy,
    }: CreateApplicationInput,
    { namedApplicant }: { namedApplicant: boolean },
  ): Promise<Application> {
    try {
      return await this.database.transaction(async (tx) => {
        await requireLiveApplicant(
          tx,
          applicantId,
          namedApplicant ? () => new NotFoundException('Applicant not found') : profileMissing,
        );
        await requireUsableCourse(tx, courseId);

        const rows = await tx
          .insert(applications)
          .values({
            applicantId,
            courseId,
            intakeSchoolYear,
            status: applicationStatus.Draft,
            lastCompletedStep,
            createdBy,
          })
          .returning();
        const row = defined(rows[0]);
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created application',
          attributes: row,
        });

        return toApplication(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** A soft-deleted application is missing. */
  async findById(
    id: string,
    options: ShowOptions = { include: new Set(), activeCoursesOnly: false },
  ): Promise<Guarded<ApplicationDetail> | null> {
    const [row] = await this.selectDetails()
      .where(and(eq(applications.id, id), notDeleted(applications)))
      .limit(1);

    return row
      ? {
          record: toDetail(row, options),
          access: {
            ownerId: row.applicant.userId,
            open: row.application.status === applicationStatus.Draft,
          },
        }
      : null;
  }

  /** Moving the draft to another course checks that course as on create. */
  async update(
    { id, courseId, intakeSchoolYear, lastCompletedStep }: UpdateApplicationInput,
    { requireOpen }: WriteOptions,
  ): Promise<Application | null> {
    const changes = { courseId, intakeSchoolYear, lastCompletedStep };

    try {
      return await this.database.transaction(async (tx) => {
        if (requireOpen) await requireDraft(tx, id);

        const current = await lockLive(tx, id);
        if (!current) return null;
        if (!hasChanges(changes)) return toApplication(current);
        if (courseId !== undefined && courseId !== current.courseId) {
          await requireUsableCourse(tx, courseId);
        }

        const rows = await tx
          .update(applications)
          .set(changes)
          .where(eq(applications.id, id))
          .returning();
        const row = defined(rows[0]);
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated application',
          old: current,
          attributes: row,
        });

        return toApplication(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /**
   * Moves a draft to `submitted`, stamping the consent given with the submit. The
   * course must still be offered. It locks the applicant, then the application,
   * as profile edits and document writes do, so none of them can commit after the
   * submit having seen a draft.
   */
  async submit(id: string): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const [owner] = await tx
        .select({ applicantId: applications.applicantId })
        .from(applications)
        .where(eq(applications.id, id));
      if (!owner) return null;

      await requireLiveApplicant(tx, owner.applicantId);
      const found = await lockLive(tx, id);
      if (!found) return null;

      if (found.status !== applicationStatus.Draft) {
        throw new RuleViolation(
          ruleCode.ApplicationNotDraft,
          'The application is no longer a draft.',
        );
      }
      await requireOfferedCourse(tx, found.courseId);

      const now = new Date();
      const rows = await tx
        .update(applications)
        .set({
          status: applicationStatus.Submitted,
          submittedAt: now,
          consentGivenAt: now,
        })
        .where(eq(applications.id, id))
        .returning();
      const row = defined(rows[0]);
      await this.record(tx, id, {
        event: auditEvent.Submitted,
        description: 'Submitted application',
        old: found,
        attributes: row,
      });

      return toApplication(row);
    });
  }

  /** Submitted to under review; anything else is `application-not-submitted`. */
  async startReview(id: string): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const found = await lockLive(tx, id);
      if (!found) return null;

      if (found.status !== applicationStatus.Submitted) {
        throw new RuleViolation(
          ruleCode.ApplicationNotSubmitted,
          'Only a submitted application can be put under review.',
        );
      }

      const rows = await tx
        .update(applications)
        .set({ status: applicationStatus.UnderReview })
        .where(eq(applications.id, id))
        .returning();
      const row = defined(rows[0]);
      await this.record(tx, id, {
        event: auditEvent.ReviewStarted,
        description: 'Started application review',
        old: found,
        attributes: row,
      });

      return toApplication(row);
    });
  }

  /** For decisions: a draft hasn't been submitted, so it can't be decided. */
  async changeStatus(id: string, status: ApplicationStatusEnum): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const found = await lockLive(tx, id);
      if (!found) return null;

      if (found.status === applicationStatus.Draft) {
        throw new RuleViolation(
          ruleCode.ApplicationNotSubmitted,
          "The application hasn't been submitted.",
        );
      }

      const rows = await tx
        .update(applications)
        .set({ status })
        .where(eq(applications.id, id))
        .returning();
      const row = defined(rows[0]);
      await this.record(tx, id, {
        event: auditEvent.Updated,
        description: 'Changed application status',
        old: found,
        attributes: row,
      });

      return toApplication(row);
    });
  }

  /** Soft delete. `false` when missing or already deleted. */
  async delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockLive(tx, id);
      if (!current || !(await softDelete(tx, applications, id))) return false;

      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted application',
        old: current,
        attributes: defined(await lockRow(tx, applications, id)),
      });
      return true;
    });
  }

  /** Restoring a live application changes nothing, and logs nothing. */
  async restore(id: string): Promise<Application | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, applications, id);
      if (!current) return null;
      if (current.deletedAt === null) return toApplication(current);

      await restore(tx, applications, id);
      const row = defined(await lockRow(tx, applications, id));
      await this.record(tx, id, {
        event: auditEvent.Restored,
        description: 'Restored application',
        old: current,
        attributes: row,
      });
      return toApplication(row);
    });
  }

  /**
   * Removes a soft-deleted application for good (`record-not-deleted`
   * otherwise), refused while it has documents. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, applications, id);
      if (
        !current ||
        !(await forceDelete(
          tx,
          applications,
          id,
          'The application still has documents and cannot be deleted.',
        ))
      ) {
        return false;
      }

      await this.record(tx, id, {
        event: auditEvent.ForceDeleted,
        description: 'Deleted application for good',
        old: current,
      });
      return true;
    });
  }
}
