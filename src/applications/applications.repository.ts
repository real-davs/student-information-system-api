import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { eq } from "drizzle-orm";
import type { Database } from "../database/database.js";
import { applications } from "../database/schema.js";
import { Application } from "./entities/application.entity.js";
import { hasChanges } from "../lib/utils.js";

const toApplication = ({
  id,
  intakeSchoolYear,
  status,
  lastCompletedStep,
  consent,
  submittedAt,
}: typeof applications.$inferSelect): Application => {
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
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async findAll(): Promise<Application[]> {
    const rows = await this.database.select().from(applications);

    return rows.map((row) => toApplication(row));
  }

  async create({
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
  }: CreateApplicationInput): Promise<Application> {
    const [row] = await this.database
      .insert(applications)
      .values({
        intakeSchoolYear,
        status,
        lastCompletedStep,
        consent,
        submittedAt: new Date(),
      })
      .returning();

    return toApplication(row);
  }

  async findById(id: string): Promise<Application | null> {
    const [row] = await this.database
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);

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

    const changes = { intakeSchoolYear, status, lastCompletedStep, consent };
    if (!hasChanges(changes)) return currentApplication;

    const [row] = await this.database
      .update(applications)
      .set(changes)
      .where(eq(applications.id, id))
      .returning();

    return row ? toApplication(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.database
      .delete(applications)
      .where(eq(applications.id, id))
      .returning({ id: applications.id });

    return rows.length > 0;
  }
}
