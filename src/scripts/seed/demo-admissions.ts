// One record at a time, in order: later ones depend on earlier ones, and the audit log reads in order.
/* oxlint-disable no-await-in-loop */
import type { INestApplicationContext } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Storage } from '@nestjs/storage';
import { and, eq, isNotNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Database } from '../../database/database.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApplicantsRepository } from '../../applicants/applicants.repository.js';
import { ApplicationDocumentsRepository } from '../../applications/application-documents/application-documents.repository.js';
import { ApplicationsRepository } from '../../applications/applications.repository.js';
import { DecisionsRepository } from '../../applications/decisions/decisions.repository.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { applicationDecisions } from '../../database/schemas/applications/application-decision.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applications } from '../../database/schemas/applications/application.js';
import { courses } from '../../database/schemas/catalog/course.js';
import { fileFolder } from '../../files/file-kinds.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { today } from '../../lib/calendar.js';
import {
  applicationDecision,
  type ApplicationDecisionEnum,
} from '../../lib/enums/application-decision.js';
import { applicationDocumentStatus } from '../../lib/enums/application-document-status.js';
import {
  applicationDocumentType,
  type ApplicationDocumentTypeEnum,
} from '../../lib/enums/application-document-type.js';
import {
  applicationStatus,
  type ApplicationStatusEnum,
} from '../../lib/enums/application-status.js';
import { civilStatus } from '../../lib/enums/civil-status.js';
import { gender, type GenderEnum } from '../../lib/enums/gender.js';
import { role } from '../../lib/enums/role.js';
import { UsersRepository } from '../../users/users.repository.js';
import { COURSE, demoEmail, SCHOOL_YEAR } from './demo-catalog.js';
import { ensureAccount } from './demo-data.js';
import { samplePdf } from './sample-pdf.js';

type DemoApplication = {
  firstName: string;
  lastName: string;
  gender: GenderEnum;
  status: ApplicationStatusEnum;
  /** Null for a draft. */
  weeksAgo: number | null;
  /** Each document, and whether the registrar has verified it. */
  documents: [ApplicationDocumentTypeEnum, 'verified' | 'pending'][];
};

const application = (
  firstName: string,
  lastName: string,
  held: GenderEnum,
  status: ApplicationStatusEnum,
  weeksAgo: number | null,
  documents: DemoApplication['documents'],
): DemoApplication => ({ firstName, lastName, gender: held, status, weeksAgo, documents });

const { Female, Male } = gender;
const { Draft, Submitted, UnderReview, Admitted, Waitlisted, Rejected } = applicationStatus;
const { Identification, Transcript, Photo, Other } = applicationDocumentType;
const { Verified, Pending } = applicationDocumentStatus;

export const demoApplications: DemoApplication[] = [
  application('Angelica', 'Ramos', Female, UnderReview, 1, [
    [Identification, Verified],
    [Transcript, Pending],
    [Photo, Pending],
  ]),
  application('Carlo', 'Reyes', Male, Submitted, 1, [
    [Identification, Pending],
    [Transcript, Pending],
    [Photo, Pending],
  ]),
  application('Bea', 'Santos', Female, Submitted, 2, [[Transcript, Pending]]),
  application('Miguel', 'Garcia', Male, Submitted, 2, [
    [Identification, Pending],
    [Photo, Pending],
  ]),
  application('Liza', 'Mendoza', Female, Submitted, 3, [
    [Identification, Pending],
    [Transcript, Pending],
  ]),
  application('Paolo', 'Villanueva', Male, UnderReview, 3, [
    [Identification, Verified],
    [Transcript, Verified],
    [Other, Pending],
  ]),
  application('Kristine', 'Bautista', Female, UnderReview, 4, [
    [Identification, Verified],
    [Transcript, Pending],
    [Photo, Verified],
  ]),
  application('Joshua', 'Cruz', Male, Admitted, 4, [
    [Identification, Verified],
    [Transcript, Verified],
    [Photo, Verified],
  ]),
  application('Patricia', 'Aquino', Female, Admitted, 5, [
    [Identification, Verified],
    [Transcript, Verified],
    [Photo, Verified],
  ]),
  application('Ramon', 'Torres', Male, Waitlisted, 5, [
    [Identification, Verified],
    [Transcript, Verified],
  ]),
  application('Andrea', 'Navarro', Female, Rejected, 6, [[Identification, Verified]]),
  application('Daniel', 'Castillo', Male, Draft, null, [[Identification, Pending]]),
  application('Sofia', 'Flores', Female, Draft, null, []),
];

const REJECTION_REASON = "The transcript did not meet the program's minimum grade requirement.";

const DAY = 24 * 60 * 60 * 1000;
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

/** 10:00 UTC on the Tuesday `weeksAgo` weeks before this one. */
const tuesday = (todayIs: string, weeksAgo: number): Date => {
  const date = new Date(`${todayIs}T10:00:00Z`);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return addDays(date, 1 - sinceMonday - weeksAgo * 7);
};

const isDecision = (status: ApplicationStatusEnum): status is ApplicationDecisionEnum =>
  Object.values<string>(applicationDecision).includes(status);

/**
 * Moves the records' own dates to when the demo says they happened, so the weekly
 * summary has something to show. The audit entries keep the time they were written.
 */
const backdate = (database: Database, applicationId: string, weeksAgo: number, todayIs: string) =>
  database.transaction(async (tx) => {
    const submittedAt = tuesday(todayIs, weeksAgo);
    const startedAt = addDays(submittedAt, -2);

    await tx
      .update(applications)
      .set({ createdAt: startedAt, submittedAt, consentGivenAt: submittedAt })
      .where(eq(applications.id, applicationId));
    const ofApplication = eq(applicationDocuments.applicationId, applicationId);
    await tx
      .update(applicationDocuments)
      .set({ createdAt: startedAt, uploadedAt: startedAt })
      .where(ofApplication);
    await tx
      .update(applicationDocuments)
      .set({ verifiedAt: addDays(submittedAt, 1) })
      .where(and(ofApplication, isNotNull(applicationDocuments.verifiedAt)));
    await tx
      .update(applicationDecisions)
      .set({ decidedAt: addDays(submittedAt, 3) })
      .where(eq(applicationDecisions.applicationId, applicationId));
  });

/** The applicant's profile. Soft-deleted ones count: they are left deleted. */
const ensureApplicant = async (
  app: INestApplicationContext,
  database: Database,
  { index, owner, demo }: { index: number; owner: User; demo: DemoApplication },
): Promise<string> => {
  const [existing] = await database
    .select({ id: applicants.id })
    .from(applicants)
    .where(eq(applicants.userId, owner.id));
  if (existing) return existing.id;

  const { id } = await app.get(ApplicantsRepository).create({
    userId: owner.id,
    firstName: demo.firstName,
    middleName: null,
    lastName: demo.lastName,
    suffix: null,
    gender: demo.gender,
    birthDate: '2008-01-15',
    civilStatus: civilStatus.Single,
    email: owner.email,
    contactNumber: `0917${String(index + 1).padStart(7, '0')}`,
  });
  return id;
};

const uploadSample = async (
  app: INestApplicationContext,
  {
    applicationId,
    type,
    owner,
  }: { applicationId: string; type: ApplicationDocumentTypeEnum; owner: User },
) => {
  const body = samplePdf(`${type} (demo document)`);
  const path = `${fileFolder.applicationDocuments}/${randomUUID()}.pdf`;
  await app.get(Storage).disk('private').put(path, body, { contentType: 'application/pdf' });

  try {
    return await app.get(ApplicationDocumentsRepository).create(
      {
        applicationId,
        type,
        originalName: `${type}.pdf`,
        path,
        mimeType: 'application/pdf',
        sizeBytes: body.length,
        uploadedBy: owner.id,
      },
      { replacementOnly: true },
    );
  } catch (error) {
    await app.get(StoredFiles).remove(path);
    throw error;
  }
};

/**
 * 13 sample applications in every status, with sample documents, for the demo
 * course. Run `seedDemoData()` first. Each applicant applies, then the demo
 * registrar reviews and decides, through the repositories the API uses: the audit
 * history, student numbers and student accounts are real, and no email is sent.
 * An applicant who already has the application is skipped. Returns the names of
 * the ones it created.
 */
export const seedDemoAdmissions = async (app: INestApplicationContext): Promise<string[]> => {
  const database = app.get<Database>(getDrizzleToken());
  const context = app.get<AuthenticationContext<User>>(AuthenticationContext);
  const repository = app.get(ApplicationsRepository);
  const documents = app.get(ApplicationDocumentsRepository);
  const todayIs = today(app.get(ConfigService).getOrThrow<string>('app.timezone'));

  const registrar = await app.get(UsersRepository).findByEmail(demoEmail(role.Registrar));
  const [course] = await database.select().from(courses).where(eq(courses.code, COURSE.code));
  if (!registrar || !course) throw new Error('Seed the demo data before the demo admissions.');

  const created: string[] = [];
  for (const [index, demo] of demoApplications.entries()) {
    const name = `${demo.firstName} ${demo.lastName}`;
    const { user: owner } = await ensureAccount(app, {
      email: `${demo.firstName}.${demo.lastName}@example.test`.toLowerCase(),
      name,
      held: role.Applicant,
    });
    const asOwner = <T>(work: () => Promise<T>) => context.run({ user: owner }, work);
    const asRegistrar = <T>(work: () => Promise<T>) => context.run({ user: registrar }, work);

    const applicantId = await asOwner(() => ensureApplicant(app, database, { index, owner, demo }));
    const [existing] = await database
      .select({ id: applications.id })
      .from(applications)
      .where(
        and(
          eq(applications.applicantId, applicantId),
          eq(applications.courseId, course.id),
          eq(applications.intakeSchoolYear, SCHOOL_YEAR),
        ),
      );
    if (existing) continue;

    const draftStep = demo.documents.length > 0 ? 3 : 2;
    const { id, uploaded } = await asOwner(async () => {
      const draft = await repository.create(
        {
          applicantId,
          courseId: course.id,
          intakeSchoolYear: SCHOOL_YEAR,
          lastCompletedStep: demo.status === Draft ? draftStep : 4,
          createdBy: owner.id,
        },
        { namedApplicant: false },
      );
      const files = [];
      for (const [type, status] of demo.documents) {
        const file = await uploadSample(app, { applicationId: draft.id, type, owner });
        files.push({ id: file.id, status });
      }
      if (demo.status !== Draft) await repository.submit(draft.id);

      return { id: draft.id, uploaded: files };
    });

    const { status } = demo;
    if (status !== Draft && status !== Submitted) {
      await asRegistrar(async () => {
        await repository.startReview(id);
        for (const file of uploaded) {
          if (file.status !== Verified) continue;
          await documents.verify(id, file.id, {
            status: Verified,
            remarks: null,
            verifiedBy: registrar.id,
          });
        }
        if (isDecision(status)) {
          await app.get(DecisionsRepository).create({
            applicationId: id,
            decision: status,
            reason: status === Rejected ? REJECTION_REASON : null,
            decidedBy: registrar.id,
          });
        }
      });
    }

    if (demo.weeksAgo !== null) await backdate(database, id, demo.weeksAgo, todayIs);
    created.push(name);
  }
  return created;
};
