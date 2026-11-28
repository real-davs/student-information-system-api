import { Inject, Injectable } from "@nestjs/common";
import { type Db, DB } from "../prisma/prisma.module.js";
import { Models } from "../prisma/contract.js";
import { Application } from "./entities/application.entity.js";

const toApplication = ({
  id,
  intakeSchoolYear,
  status,
  lastCompletedStep,
  consent,
  submittedAt,
}: Models.public_Application): Application => {
  return {
    id,
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
    submittedAt: submittedAt.toISOString(),
  };
};

type CreateApplicationInput = Omit<Application, "id" | "submittedAt">;

type UpdateApplicationInput = Partial<CreateApplicationInput> & { id: string };

@Injectable()
export class ApplicationsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findAll(): Promise<Application[]> {
    const rows = await this.db.orm.public.Application.all();

    return rows.map((row) => toApplication(row));
  }

  async create({
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
  }: CreateApplicationInput): Promise<Application> {
    const row = await this.db.orm.public.Application.create({
      intakeSchoolYear,
      status,
      lastCompletedStep,
      consent,
      submittedAt: new Date(),
    });

    return toApplication(row);
  }

  async findById(id: string): Promise<Application | null> {
    const row = await this.db.orm.public.Application.whereUnique({
      id,
    }).first();

    return row ? toApplication(row) : null;
  }

  async update({
    id,
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
  }: UpdateApplicationInput): Promise<Application | null> {
    const currentApplication = await this.findById(id);
    if (!currentApplication) return null;

    const row = await this.db.orm.public.Application.whereUnique({ id }).update(
      {
        intakeSchoolYear,
        status,
        lastCompletedStep,
        consent,
      },
    );

    return row ? toApplication(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const row = await this.db.orm.public.Application.whereUnique({
      id,
    }).delete();

    return row !== null;
  }
}
