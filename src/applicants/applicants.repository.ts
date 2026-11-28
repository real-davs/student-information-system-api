import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { eq } from "drizzle-orm";
import type { Database } from "../database/database.js";
import { applicants } from "../database/schema.js";
import { Applicant } from "./entities/applicant.entity.js";
import {
  hasChanges,
  normalizeEmail,
  rejectDuplicateEmail,
} from "../lib/utils.js";

const toApplicant = ({
  id,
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

type UpdateApplicantInput = Partial<CreateApplicantInput> & { id: string };

@Injectable()
export class ApplicantsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async findAll(): Promise<Applicant[]> {
    const rows = await this.database.select().from(applicants);

    return rows.map((row) => toApplicant(row));
  }

  async create({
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
      .catch(rejectDuplicateEmail);

    return toApplicant(row);
  }

  async findById(id: string): Promise<Applicant | null> {
    const [row] = await this.database
      .select()
      .from(applicants)
      .where(eq(applicants.id, id))
      .limit(1);

    return row ? toApplicant(row) : null;
  }

  async update({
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
  }: UpdateApplicantInput): Promise<Applicant | null> {
    const currentApplicant = await this.findById(id);
    if (!currentApplicant) return null;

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
    if (!hasChanges(changes)) return currentApplicant;

    const [row] = await this.database
      .update(applicants)
      .set(changes)
      .where(eq(applicants.id, id))
      .returning()
      .catch(rejectDuplicateEmail);

    return row ? toApplicant(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.database
      .delete(applicants)
      .where(eq(applicants.id, id))
      .returning({ id: applicants.id });

    return rows.length > 0;
  }
}
