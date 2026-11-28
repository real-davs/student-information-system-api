import { ConflictException, Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, count, eq, getColumns } from "drizzle-orm";
import { toApplicant } from "../applicants/applicants.repository.js";
import {
  type ListWindow,
  offsetOf,
  type Page,
  toPage,
} from "../lib/list-query.js";
import type { ApplicationListItem } from "./applications.list.js";
import type { Database } from "../database/database.js";
import { applicants, applications } from "../database/schema.js";
import { Application } from "./entities/application.entity.js";
import { requireDraft } from "./require-draft.js";
import {
  applicationStatus,
  type ApplicationStatusEnum,
} from "../lib/enums/application-status.js";
import type { Guarded } from "../lib/record-access.js";
import { ruleCode } from "../lib/enums/rule-code.js";
import { RuleViolation } from "../lib/rule-violation.js";
import {
  hasChanges,
  isUniqueViolation,
  rejectReferenced,
} from "../lib/utils.js";

const toApplication = ({
  id,
  applicantId,
  intakeSchoolYear,
  status,
  lastCompletedStep,
  consent,
  submittedAt,
}: typeof applications.$inferSelect): Application => {
  return {
    id,
    applicantId,
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
    submittedAt: submittedAt?.toISOString() ?? null,
  };
};

type CreateApplicationInput = Pick<
  Application,
  "applicantId" | "intakeSchoolYear" | "lastCompletedStep" | "consent"
>;

type UpdateApplicationInput = Partial<
  Omit<CreateApplicationInput, "applicantId">
> & { id: string };

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

const rejectDuplicateYear = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException(
      "There is already an application for that school year.",
    );
  }
  throw error;
};

@Injectable()
export class ApplicationsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  /** One page, of only `ownerId`'s applications when given. */
  async findAll(
    window: ListWindow<"applicant">,
    ownerId?: string,
  ): Promise<Page<ApplicationListItem>> {
    const where = and(
      ownerId ? eq(applicants.userId, ownerId) : undefined,
      window.where,
    );
    const [rows, [{ total }]] = await Promise.all([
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
        ...(window.include.has("applicant") && {
          applicant: toApplicant(row.applicant),
        }),
      })),
      total,
      window,
    );
  }

  /** The id of the user's applicant profile, if they have one. */
  async findApplicantId(userId: string): Promise<string | null> {
    const [row] = await this.database
      .select({ id: applicants.id })
      .from(applicants)
      .where(eq(applicants.userId, userId))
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
    const [row] = await this.database
      .insert(applications)
      .values({
        applicantId,
        intakeSchoolYear,
        status: applicationStatus.Draft,
        lastCompletedStep,
        consent,
        submittedAt: null,
      })
      .returning()
      .catch(rejectDuplicateYear);

    return toApplication(row);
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
    {
      id,
      intakeSchoolYear,
      lastCompletedStep,
      consent,
    }: UpdateApplicationInput,
    { requireOpen }: WriteOptions,
  ): Promise<Application | null> {
    const changes = { intakeSchoolYear, lastCompletedStep, consent };

    try {
      return this.database.transaction(
        (tx) => {
          if (requireOpen) requireDraft(tx, id);

          const where = eq(applications.id, id);
          const row = hasChanges(changes)
            ? tx
                .update(applications)
                .set(changes)
                .where(where)
                .returning()
                .get()
            : tx.select().from(applications).where(where).get();

          return row ? toApplication(row) : null;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      return rejectDuplicateYear(error);
    }
  }

  /** Moves a draft with consent to `submitted`. */
  async submit(id: string): Promise<Application | null> {
    return this.database.transaction(
      (tx) => {
        const where = eq(applications.id, id);
        const found = tx.select().from(applications).where(where).get();
        if (!found) return null;

        requireDraft(tx, id);
        if (!found.consent) {
          throw new RuleViolation(
            ruleCode.ConsentRequired,
            "Give consent before submitting.",
          );
        }

        return toApplication(
          tx
            .update(applications)
            .set({
              status: applicationStatus.Submitted,
              submittedAt: new Date(),
            })
            .where(where)
            .returning()
            .all()[0],
        );
      },
      { behavior: "immediate" },
    );
  }

  /** For reviews: a draft hasn't been submitted, so it can't be reviewed. */
  async changeStatus(
    id: string,
    status: ApplicationStatusEnum,
  ): Promise<Application | null> {
    return this.database.transaction(
      (tx) => {
        const where = eq(applications.id, id);
        const found = tx.select().from(applications).where(where).get();
        if (!found) return null;

        if (found.status === applicationStatus.Draft) {
          throw new RuleViolation(
            ruleCode.ApplicationNotSubmitted,
            "The application hasn't been submitted.",
          );
        }

        return toApplication(
          tx
            .update(applications)
            .set({ status })
            .where(where)
            .returning()
            .all()[0],
        );
      },
      { behavior: "immediate" },
    );
  }

  async delete(id: string, { requireOpen }: WriteOptions): Promise<boolean> {
    try {
      return this.database.transaction(
        (tx) => {
          if (requireOpen) requireDraft(tx, id);

          const rows = tx
            .delete(applications)
            .where(eq(applications.id, id))
            .returning({ id: applications.id })
            .all();

          return rows.length > 0;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      return rejectReferenced("Delete the application's documents first.")(
        error,
      );
    }
  }
}
