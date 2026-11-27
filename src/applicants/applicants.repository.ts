import { Inject, Injectable } from "@nestjs/common";
import { type Db, DB } from "../prisma/prisma.module.js";
import { Applicant } from "./entities/applicant.entity.js";
import { Models } from "../prisma/contract.js";
import { normalizeEmail, rejectDuplicateEmail } from "../lib/utils.js";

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
}: Models.public_Applicant): Applicant => {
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
  constructor(@Inject(DB) private readonly db: Db) {}

  async findAll(): Promise<Applicant[]> {
    const rows = await this.db.orm.public.Applicant.all();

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

    const row = await this.db.orm.public.Applicant.create({
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email: normalized,
      contactNumber,
    }).catch(rejectDuplicateEmail);

    return toApplicant(row);
  }

  async findById(id: string): Promise<Applicant | null> {
    const row = await this.db.orm.public.Applicant.whereUnique({ id }).first();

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

    const row = await this.db.orm.public.Applicant.whereUnique({ id }).update({
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email: normalized,
      contactNumber,
    });

    return row ? toApplicant(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const row = await this.db.orm.public.Applicant.whereUnique({ id }).delete();

    return row !== null;
  }
}
