import { randomUUID } from 'node:crypto';
import type { Database } from '../../src/database/database.js';
import type { ApplicationStatusEnum } from '../../src/lib/enums/application-status.js';
import { applicants } from '../../src/database/schemas/applicants/applicant.js';
import { applications } from '../../src/database/schemas/applications/application.js';
import { users } from '../../src/database/schemas/users/user.js';

/** Rows that records need before they can exist. Each returns the new id. */
export const seedUser = async (database: Database) => {
  const id = randomUUID();
  await database.insert(users).values({
    id,
    name: 'Seed',
    email: `${id}@example.com`,
    password: 'hashed',
  });
  return id;
};

export const seedApplicant = async (database: Database, userId?: string) => {
  const id = randomUUID();
  await database.insert(applicants).values({
    id,
    userId: userId ?? (await seedUser(database)),
    firstName: 'Maria',
    lastName: 'Dela Cruz',
    gender: 'female',
    birthDate: '2008-03-14',
    civilStatus: 'single',
    email: `${id}@example.com`,
    contactNumber: '09123456789',
  });
  return id;
};

export const seedApplication = async (
  database: Database,
  applicantId: string,
  {
    status = 'draft',
    intakeSchoolYear = 2027,
  }: { status?: ApplicationStatusEnum; intakeSchoolYear?: number } = {},
) => {
  const id = randomUUID();
  await database.insert(applications).values({
    id,
    applicantId,
    intakeSchoolYear,
    status,
    consent: true,
    submittedAt: status === 'draft' ? null : new Date(),
  });
  return id;
};
