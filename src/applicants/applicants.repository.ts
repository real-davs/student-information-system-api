import { ConflictException, Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq, ne } from "drizzle-orm";
import type { Database, Transaction } from "../database/database.js";
import { applicants, applications } from "../database/schema.js";
import { applicationStatus } from "../lib/enums/application-status.js";
import type { Guarded } from "../lib/record-access.js";
import { Applicant } from "./entities/applicant.entity.js";
import {
  hasChanges,
  isUniqueViolation,
  normalizeEmail,
  rejectDuplicateEmail,
  rejectReferenced,
} from "../lib/utils.js";

const toApplicant = ({
  id,
  userId,
  firstName,
  middleName = null,
  lastName,
  suffix = null,
  gender,
  birthDate,
  civilStatus,
  email,
  contactNumber,
}: typeof applicants.$inferSelect): Applicant => {
  return {
    id,
    userId,
    firstName,
    middleName,
    lastName,
    suffix,
    gender,
    birthDate,
    civilStatus,
    email,
    contactNumber,
  };
};

type CreateApplicantInput = Omit<Applicant, "id">;

type UpdateApplicantInput = Partial<Omit<CreateApplicantInput, "userId">> & {
  id: string;
};

/** `requireOpen` refuses the write once an application has left draft. */
type WriteOptions = { requireOpen: boolean };

const isLocked = (tx: Database | Transaction, applicantId: string) =>
  tx
    .select({ id: applications.id })
    .from(applications)
    .where(
      and(
        eq(applications.applicantId, applicantId),
        ne(applications.status, applicationStatus.Draft),
      ),
    )
    .limit(1)
    .all().length > 0;

const requireUnlocked = (tx: Transaction, applicantId: string) => {
  if (isLocked(tx, applicantId)) {
    throw new ConflictException(
      "The profile is locked: an application has been submitted.",
    );
  }
};

/** Both the email and the owner are unique, so say which one clashed. */
const rejectDuplicateApplicant = (error: unknown): never => {
  if (isUniqueViolation(error, "applicants.user_id")) {
    throw new ConflictException("You already have an applicant profile.");
  }
  return rejectDuplicateEmail(error);
};

@Injectable()
export class ApplicantsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  /** Only `ownerId`'s profile when given, otherwise everyone's. */
  async findAll(ownerId?: string): Promise<Applicant[]> {
    const rows = await this.database
      .select()
      .from(applicants)
      .where(ownerId ? eq(applicants.userId, ownerId) : undefined);

    return rows.map((row) => toApplicant(row));
  }

  async create({
    userId,
    firstName,
    middleName = null,
    lastName,
    suffix = null,
    gender,
    birthDate,
    civilStatus,
    email,
    contactNumber,
  }: CreateApplicantInput): Promise<Applicant> {
    const normalized = normalizeEmail(email);

    const [row] = await this.database
      .insert(applicants)
      .values({
        userId,
        firstName,
        middleName,
        lastName,
        suffix,
        gender,
        birthDate,
        civilStatus,
        email: normalized,
        contactNumber,
      })
      .returning()
      .catch(rejectDuplicateApplicant);

    return toApplicant(row);
  }

  async findById(id: string): Promise<Guarded<Applicant> | null> {
    const [row] = await this.database
      .select()
      .from(applicants)
      .where(eq(applicants.id, id))
      .limit(1);

    return row
      ? {
          record: toApplicant(row),
          access: { ownerId: row.userId, open: !isLocked(this.database, id) },
        }
      : null;
  }

  async update(
    {
      id,
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email,
      contactNumber,
    }: UpdateApplicantInput,
    { requireOpen }: WriteOptions,
  ): Promise<Applicant | null> {
    const normalized = email ? normalizeEmail(email) : undefined;

    const changes = {
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email: normalized,
      contactNumber,
    };

    try {
      return this.database.transaction(
        (tx) => {
          if (requireOpen) requireUnlocked(tx, id);

          const where = eq(applicants.id, id);
          const row = hasChanges(changes)
            ? tx.update(applicants).set(changes).where(where).returning().get()
            : tx.select().from(applicants).where(where).get();

          return row ? toApplicant(row) : null;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      return rejectDuplicateEmail(error);
    }
  }

  async delete(id: string, { requireOpen }: WriteOptions): Promise<boolean> {
    try {
      return this.database.transaction(
        (tx) => {
          if (requireOpen) requireUnlocked(tx, id);

          const rows = tx
            .delete(applicants)
            .where(eq(applicants.id, id))
            .returning({ id: applicants.id })
            .all();

          return rows.length > 0;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      return rejectReferenced("Delete the applicant's applications first.")(
        error,
      );
    }
  }
}
