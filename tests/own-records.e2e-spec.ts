import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { attendanceRecords } from '../src/database/schemas/sections/attendance-record.js';
import { sectionSchedules } from '../src/database/schemas/sections/section-schedule.js';
import { sections } from '../src/database/schemas/sections/section.js';
import { requirementReviews } from '../src/database/schemas/students/requirement-review.js';
import { students } from '../src/database/schemas/students/student.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import {
  seedCourse,
  seedCurriculum,
  seedCurriculumSubject,
  seedEnrollment,
  seedGrade,
  seedRequirement,
  seedSection,
  seedStudent,
  seedStudentCurriculum,
  seedStudentRequirement,
  seedSubject,
  seedTeacher,
  seedTerm,
  seedUser,
} from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe("A student's own records (e2e)", () => {
  const password = 'correct horse battery';
  const routes = [
    'schedule',
    'grades',
    'attendance',
    'requirements',
    'enrollment-status',
    'curriculum',
  ];
  let app: NestExpressApplication;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let student: string;
  let sectionId: string;
  let termId: string;
  let enrollmentId: string;
  let otherEnrollmentId: string;

  const account = async (email: string, roles: RoleEnum[]) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Maria Dela Cruz',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles,
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return { id, token: tokenBody(signedIn).token };
  };

  const read = (path: string, token = student) =>
    request(app.getHttpServer())
      .get(`/api/v1/students/me/${path}`)
      .set('Authorization', `Bearer ${token}`);

  const setSubmitted = (gradesSubmittedAt: Date | null) =>
    database.update(sections).set({ gradesSubmittedAt }).where(eq(sections.id, sectionId));

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();

    const maria = await account('maria@example.com', ['applicant', 'student']);
    student = maria.token;
    const { id: studentId } = await seedStudent(database);
    await database.update(students).set({ userId: maria.id }).where(eq(students.id, studentId));

    termId = await seedTerm(database);
    sectionId = await seedSection(database, termId);
    await database
      .update(sections)
      .set({ teacherId: (await seedTeacher(database)).id })
      .where(eq(sections.id, sectionId));
    await database
      .insert(sectionSchedules)
      .values({ sectionId, dayOfWeek: 'monday', startsAt: '08:00', endsAt: '09:30', room: '101' });
    enrollmentId = await seedEnrollment(database, studentId, sectionId);
    await seedGrade(database, enrollmentId, 'passed');
    // Not hers, or not any more.
    await seedEnrollment(database, studentId, await seedSection(database, termId), 'dropped');
    const other = await seedStudent(database);
    otherEnrollmentId = await seedEnrollment(database, other.id, sectionId);

    const recordedBy = await seedUser(database);
    const mark = { sectionId, recordedBy, remarks: 'For staff' };
    await database.insert(attendanceRecords).values([
      { ...mark, enrollmentId, attendedOn: '2027-08-17', status: 'late' },
      { ...mark, enrollmentId, attendedOn: '2027-08-10', status: 'present' },
      { ...mark, enrollmentId: otherEnrollmentId, attendedOn: '2027-08-10', status: 'absent' },
    ]);

    const requirementId = await seedRequirement(database, 'BIRTH_CERT');
    const owed = await seedStudentRequirement(database, studentId, requirementId, 'rejected');
    await seedStudentRequirement(database, other.id, requirementId, 'approved');
    await database.insert(requirementReviews).values({
      studentRequirementId: owed,
      decision: 'rejected',
      remarks: 'Blurry',
      reviewedBy: recordedBy,
    });

    const [taken] = await database.select().from(sections).where(eq(sections.id, sectionId));
    const curriculumId = await seedCurriculum(database, await seedCourse(database));
    await seedStudentCurriculum(database, studentId, curriculumId);
    await seedCurriculumSubject(database, curriculumId, taken?.subjectId ?? '');
    await seedCurriculumSubject(database, curriculumId, await seedSubject(database), {
      yearLevel: 'second',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('is for students with a record only', async () => {
    // Sign-in is rate limited, so each account signs in once.
    const tokens: string[] = [];
    for (const held of ['registrar', 'teacher', 'applicant', 'admin'] as const) {
      tokens.push((await account(`${held}@example.com`, [held])).token);
    }
    const { token: noRecord } = await account('no-record@example.com', ['student']);

    for (const route of routes) {
      for (const token of tokens) await read(route, token).expect(403);
      await read(route, noRecord).expect(404);
    }
  });

  it('shows the schedule of enrolled classes, by term', async () => {
    const schedule = await read('schedule').expect(200);
    const body: unknown = schedule.body;
    expect(body).toMatchObject([
      {
        enrollmentId,
        sectionCode: 'A',
        teacherName: 'Seed Teacher',
        term: { id: termId },
        schedules: [{ dayOfWeek: 'monday', startsAt: '08:00', endsAt: '09:30', room: '101' }],
      },
    ]);
    const inTerm = await read(`schedule?termId=${termId}`).expect(200);
    expect(inTerm.body).toEqual(body);
    await read('schedule?termId=00000000-0000-4000-8000-000000000000').expect(200, []);
    await read('schedule?termId=nope').expect(422);
    await read('schedule?studentId=x').expect(422);
  });

  it('hides grades, and progress, until they are submitted and after an unlock', async () => {
    const shows = async (grade: object, progress: string) => {
      const grades = await read('grades').expect(200);
      expect(grades.body).toMatchObject([{ enrollmentId, ...grade }]);
      const curriculum = await read('curriculum').expect(200);
      expect(curriculum.body).toMatchObject({
        subjects: [{ progress }, { yearLevel: 'second', progress: 'not-taken' }],
      });
    };

    await shows({ submittedAt: null, grade: null, remarks: null }, 'in-progress');
    await setSubmitted(new Date());
    await shows({ grade: '1.50', remarks: 'passed' }, 'passed');
    await setSubmitted(null);
    await shows({ submittedAt: null, grade: null, remarks: null }, 'in-progress');
  });

  it("shows attendance without the staff's remarks", async () => {
    const attendance = await read('attendance').expect(200);
    const body: unknown = attendance.body;
    expect(body).toMatchObject([{ present: 1, absent: 0, late: 1, excused: 0 }]);
    expect(body).toHaveProperty(
      [0, 'days'],
      [
        { date: '2027-08-10', status: 'present' },
        { date: '2027-08-17', status: 'late' },
      ],
    );
  });

  it('shows requirements without staff details, and clearance', async () => {
    const requirements = await read('requirements').expect(200);
    const { text } = requirements;
    const body: unknown = requirements.body;
    expect(body).toMatchObject({
      data: [{ code: 'BIRTH_CERT', status: 'rejected', remarks: 'Blurry', uploadedAt: null }],
      meta: { total: 1 },
    });
    expect(text).not.toContain('reviewedBy');
    expect(text).not.toContain('uploadedBy');
    await read('requirements?filter[status]=approved')
      .expect(200)
      .expect((response) => expect(response.body).toHaveProperty('data', []));

    const status = await read('enrollment-status').expect(200);
    expect(status.body).toMatchObject({
      cleared: false,
      missing: ['requirement:BIRTH_CERT', 'consent'],
    });
  });
});
