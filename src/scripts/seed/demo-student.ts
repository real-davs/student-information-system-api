// One record at a time, in order: later ones depend on earlier ones, and the audit log reads in order.
/* oxlint-disable no-await-in-loop */
import type { INestApplicationContext } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApplicantsRepository } from '../../applicants/applicants.repository.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { curricula } from '../../database/schemas/catalog/curriculum.js';
import { subjects } from '../../database/schemas/catalog/subject.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { sections } from '../../database/schemas/sections/section.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { students } from '../../database/schemas/students/student.js';
import { EnrollmentsRepository } from '../../enrollments/enrollments.repository.js';
import { civilStatus } from '../../lib/enums/civil-status.js';
import { gender } from '../../lib/enums/gender.js';
import { requirementReviewDecision } from '../../lib/enums/requirement-review-decision.js';
import { role } from '../../lib/enums/role.js';
import { studentRequirementStatus } from '../../lib/enums/student-requirement-status.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined } from '../../lib/utils.js';
import { insertPendingRequirements } from '../../students/student-requirements.js';
import { StudentRequirementsRepository } from '../../students/student-requirements/student-requirements.repository.js';
import { insertStudent, StudentsRepository } from '../../students/students.repository.js';
import { UsersRepository } from '../../users/users.repository.js';
import { demoEmail, SCHOOL_YEAR } from './demo-catalog.js';

type Placement = { courseId: string; termId: string; registrar: User };

/** The student record, with its applicant profile. An existing one is left as it is. */
const ensureStudent = async (
  app: INestApplicationContext,
  database: Database,
  { courseId, registrar }: Placement,
): Promise<{ student: typeof students.$inferSelect; created: boolean }> => {
  const { id: userId, email } = defined(
    await app.get(UsersRepository).findByEmail(demoEmail(role.Student)),
  );
  const [existing] = await database.select().from(students).where(eq(students.userId, userId));
  if (existing) return { student: existing, created: false };

  const [profile] = await database
    .select({ id: applicants.id })
    .from(applicants)
    .where(eq(applicants.userId, userId));
  const { id: applicantId } =
    profile ??
    (await app.get(ApplicantsRepository).create({
      userId,
      firstName: 'Demo',
      middleName: null,
      lastName: 'Student',
      suffix: null,
      gender: gender.Female,
      birthDate: '2008-01-15',
      civilStatus: civilStatus.Single,
      email,
      contactNumber: '09170000000',
    }));
  const [curriculum] = await database
    .select({ id: curricula.id })
    .from(curricula)
    .where(and(eq(curricula.courseId, courseId), eq(curricula.intakeSchoolYear, SCHOOL_YEAR)));

  const audit = app.get(AuditService);
  const student = await database.transaction(async (tx) => {
    const row = await insertStudent(tx, audit, {
      userId,
      applicantId,
      courseId,
      admissionSchoolYear: SCHOOL_YEAR,
      curriculumId: defined(curriculum).id,
      assignedBy: registrar.id,
    });
    await insertPendingRequirements(tx, audit, row.id);
    return row;
  });
  return { student, created: true };
};

/** What enrolling needs: consent, and every requirement approved. */
const clear = async (
  app: INestApplicationContext,
  database: Database,
  student: typeof students.$inferSelect,
  registrar: User,
): Promise<void> => {
  const repository = app.get(StudentsRepository);
  if (student.consentVersion === null) {
    await repository.recordConsent(student.id, repository.privacyNoticeVersion);
  }

  const pending = await database
    .select({ id: studentRequirements.id })
    .from(studentRequirements)
    .where(
      and(
        eq(studentRequirements.studentId, student.id),
        eq(studentRequirements.status, studentRequirementStatus.Pending),
      ),
    );
  for (const { id } of pending) {
    await app.get(StudentRequirementsRepository).createReview({
      studentId: student.id,
      studentRequirementId: id,
      decision: requirementReviewDecision.Approved,
      remarks: null,
      reviewedBy: registrar.id,
    });
  }
};

/**
 * The demo student's record, cleared and seated in the demo term's sections. A
 * student with any enrollment, dropped ones included, is left as they are, so a run
 * that stopped before enrolling is finished. A section the enrollment checks
 * refuse, because the demo data was edited, is skipped.
 */
export const seedDemoStudent = async (
  app: INestApplicationContext,
  database: Database,
  placement: Placement,
): Promise<{ students: string[]; enrollments: string[] }> => {
  const { student, created } = await ensureStudent(app, database, placement);
  const seeded = { students: created ? [student.studentNumber] : [], enrollments: [] as string[] };
  if ((await database.$count(enrollments, eq(enrollments.studentId, student.id))) > 0) {
    return seeded;
  }
  await clear(app, database, student, placement.registrar);

  // By code, so a corequisite comes first (CS 111 before CS 112).
  const offered = await database
    .select({ id: sections.id, code: subjects.code })
    .from(sections)
    .innerJoin(subjects, eq(sections.subjectId, subjects.id))
    .where(and(eq(sections.termId, placement.termId), eq(sections.code, 'A'), notDeleted(sections)))
    .orderBy(asc(subjects.code));
  for (const { id, code } of offered) {
    try {
      await app.get(EnrollmentsRepository).enroll({
        studentId: student.id,
        sectionId: id,
        reason: 'Demo enrollment',
        enrolledBy: placement.registrar.id,
      });
      seeded.enrollments.push(`${code} A`);
    } catch (error) {
      if (!(error instanceof RuleViolation)) throw error;
    }
  }
  return seeded;
};
