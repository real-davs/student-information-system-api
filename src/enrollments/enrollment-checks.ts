import { and, asc, count, eq, exists, gt, inArray, lt, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Transaction } from '../database/database.js';
import type { StudentRow } from '../students/student.mapper.js';
import { curriculumRequisites } from '../database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../database/schemas/catalog/curriculum-subject.js';
import { subjects } from '../database/schemas/catalog/subject.js';
import { terms } from '../database/schemas/catalog/term.js';
import { enrollments } from '../database/schemas/enrollments/enrollment.js';
import { grades } from '../database/schemas/enrollments/grade.js';
import { loadOverrides } from '../database/schemas/enrollments/load-override.js';
import { sectionSchedules } from '../database/schemas/sections/section-schedule.js';
import { sections } from '../database/schemas/sections/section.js';
import { studentCurricula } from '../database/schemas/students/student-curriculum.js';
import { enrollmentStatus } from '../lib/enums/enrollment-status.js';
import { gradeRemarks } from '../lib/enums/grade-remarks.js';
import { requisiteType } from '../lib/enums/requisite-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { studentStatus } from '../lib/enums/student-status.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { determineEnrollmentClearance } from '../students/enrollment-clearance.js';
import { countedTenths, unitLimitTenths } from './unit-load.js';

/** What the checks judge. The caller holds locks on all of them. */
export type Candidate = {
  student: StudentRow;
  account: { deactivatedAt: Date | null };
  section: typeof sections.$inferSelect;
  term: typeof terms.$inferSelect;
  privacyNoticeVersion: string;
};

/** The student's enrolled seats in the term. */
const isSeatThisTerm = ({ student, term }: Candidate) =>
  and(
    eq(enrollments.studentId, student.id),
    eq(enrollments.termId, term.id),
    eq(enrollments.status, enrollmentStatus.Enrolled),
  );

const requireActiveStudent = ({ student, account }: Candidate): void => {
  if (student.status !== studentStatus.Active || account.deactivatedAt !== null) {
    throw new RuleViolation(
      ruleCode.RecordDeactivated,
      'Only an active student with an active account can be enrolled.',
    );
  }
};

const requireNoSeatInSubject = async (tx: Transaction, candidate: Candidate): Promise<void> => {
  const [seat] = await tx
    .select({ id: enrollments.id })
    .from(enrollments)
    .innerJoin(sections, eq(enrollments.sectionId, sections.id))
    .where(and(isSeatThisTerm(candidate), eq(sections.subjectId, candidate.section.subjectId)))
    .limit(1);
  if (seat) {
    throw new RuleViolation(
      ruleCode.AlreadyEnrolled,
      'The student already has a seat in this subject this term.',
      { enrollmentId: seat.id },
    );
  }
};

const requireCleared = async (
  tx: Transaction,
  { student, privacyNoticeVersion }: Candidate,
): Promise<void> => {
  const { cleared, missing } = await determineEnrollmentClearance(
    tx,
    student,
    privacyNoticeVersion,
  );
  if (!cleared) {
    throw new RuleViolation(ruleCode.NotCleared, 'The student is not cleared to enroll.', {
      missing,
    });
  }
};

/** The subject's place in the student's current curriculum, in the section's term, at any year. */
const requirePlacement = async (
  tx: Transaction,
  { student, section, term }: Candidate,
): Promise<{ id: string; curriculumId: string }> => {
  const [placement] = await tx
    .select({ id: curriculumSubjects.id, curriculumId: curriculumSubjects.curriculumId })
    .from(curriculumSubjects)
    .innerJoin(studentCurricula, eq(studentCurricula.curriculumId, curriculumSubjects.curriculumId))
    .where(
      and(
        eq(studentCurricula.studentId, student.id),
        eq(studentCurricula.isCurrent, true),
        eq(curriculumSubjects.subjectId, section.subjectId),
        eq(curriculumSubjects.term, term.term),
      ),
    )
    .limit(1);
  if (!placement) {
    throw new RuleViolation(
      ruleCode.NotInCurriculum,
      "The subject is not in the student's curriculum for this term.",
    );
  }
  return placement;
};

/** Prerequisites first, then corequisites. */
const requireRequisites = async (
  tx: Transaction,
  candidate: Candidate,
  placementId: string,
): Promise<void> => {
  const requisites = await tx
    .select({
      subjectId: subjects.id,
      code: subjects.code,
      type: curriculumRequisites.type,
    })
    .from(curriculumRequisites)
    .innerJoin(curriculumSubjects, eq(curriculumRequisites.requisiteId, curriculumSubjects.id))
    .innerJoin(subjects, eq(curriculumSubjects.subjectId, subjects.id))
    .where(eq(curriculumRequisites.curriculumSubjectId, placementId))
    .orderBy(asc(subjects.code));
  if (requisites.length === 0) return;

  const required = inArray(
    sections.subjectId,
    requisites.map(({ subjectId }) => subjectId),
  );
  // In any term, deleted sections included.
  const passedRows = await tx
    .select({ subjectId: sections.subjectId })
    .from(enrollments)
    .innerJoin(sections, eq(enrollments.sectionId, sections.id))
    .innerJoin(grades, eq(grades.enrollmentId, enrollments.id))
    .where(
      and(
        eq(enrollments.studentId, candidate.student.id),
        eq(grades.remarks, gradeRemarks.Passed),
        required,
      ),
    );
  const takenRows = await tx
    .select({ subjectId: sections.subjectId })
    .from(enrollments)
    .innerJoin(sections, eq(enrollments.sectionId, sections.id))
    .where(and(isSeatThisTerm(candidate), required));
  const passed = new Set(passedRows.map(({ subjectId }) => subjectId));
  const taken = new Set(takenRows.map(({ subjectId }) => subjectId));

  const unmet = requisites.filter(({ subjectId }) => !passed.has(subjectId));
  const prerequisites = unmet.filter(({ type }) => type === requisiteType.Prerequisite);
  if (prerequisites.length > 0) {
    throw new RuleViolation(ruleCode.PrerequisiteNotMet, 'A prerequisite has not been passed.', {
      missing: prerequisites.map(({ code }) => code),
    });
  }
  const corequisites = unmet.filter(
    ({ type, subjectId }) => type === requisiteType.Corequisite && !taken.has(subjectId),
  );
  if (corequisites.length > 0) {
    throw new RuleViolation(
      ruleCode.CorequisiteNotMet,
      'A corequisite must be taken this term or already passed. Enroll the corequisite first.',
      { missing: corequisites.map(({ code }) => code) },
    );
  }
};

/** Meetings on the same day conflict when each starts before the other ends. */
const requireNoConflict = async (tx: Transaction, candidate: Candidate): Promise<void> => {
  const { section } = candidate;
  const other = alias(sectionSchedules, 'other_schedules');
  const overlapping = tx
    .select({ id: other.id })
    .from(other)
    .innerJoin(
      sectionSchedules,
      and(
        eq(sectionSchedules.dayOfWeek, other.dayOfWeek),
        lt(sectionSchedules.startsAt, other.endsAt),
        gt(sectionSchedules.endsAt, other.startsAt),
      ),
    )
    .where(and(eq(other.sectionId, sections.id), eq(sectionSchedules.sectionId, section.id)));

  const conflicts = await tx
    .select({ sectionId: sections.id, sectionCode: sections.code, subjectCode: subjects.code })
    .from(enrollments)
    .innerJoin(sections, eq(enrollments.sectionId, sections.id))
    .innerJoin(subjects, eq(sections.subjectId, subjects.id))
    .where(and(isSeatThisTerm(candidate), ne(sections.id, section.id), exists(overlapping)))
    .orderBy(asc(subjects.code));
  if (conflicts.length > 0) {
    throw new RuleViolation(
      ruleCode.ScheduleConflict,
      "The section meets at the same time as another of the student's sections.",
      { conflicts },
    );
  }
};

const requireFreeSeat = async (tx: Transaction, { section }: Candidate): Promise<void> => {
  const [row] = await tx
    .select({ taken: count() })
    .from(enrollments)
    .where(
      and(eq(enrollments.sectionId, section.id), eq(enrollments.status, enrollmentStatus.Enrolled)),
    );
  if ((row?.taken ?? 0) >= section.capacity) {
    throw new RuleViolation(ruleCode.SectionFull, 'The section has no free seat.', {
      capacity: section.capacity,
    });
  }
};

const countable = { units: subjects.units, countsTowardLoad: subjects.countsTowardLoad };

const requireWithinLimit = async (
  tx: Transaction,
  candidate: Candidate,
  curriculumId: string,
): Promise<void> => {
  const { student, section, term } = candidate;
  const added = await tx.select(countable).from(subjects).where(eq(subjects.id, section.subjectId));
  const current = await tx
    .select(countable)
    .from(enrollments)
    .innerJoin(sections, eq(enrollments.sectionId, sections.id))
    .innerJoin(subjects, eq(sections.subjectId, subjects.id))
    .where(isSeatThisTerm(candidate));
  const prescribed = await tx
    .select(countable)
    .from(curriculumSubjects)
    .innerJoin(subjects, eq(curriculumSubjects.subjectId, subjects.id))
    .where(
      and(
        eq(curriculumSubjects.curriculumId, curriculumId),
        eq(curriculumSubjects.yearLevel, student.yearLevel),
        eq(curriculumSubjects.term, term.term),
      ),
    );
  const [override] = await tx
    .select({ unitLimit: loadOverrides.unitLimit })
    .from(loadOverrides)
    .where(and(eq(loadOverrides.studentId, student.id), eq(loadOverrides.termId, term.id)));

  const tenths = countedTenths([...current, ...added]);
  const limit = unitLimitTenths({
    override: override?.unitLimit ?? null,
    termDefault: term.defaultUnitLimit,
    prescribedTenths: countedTenths(prescribed),
  });
  if (tenths > limit) {
    throw new RuleViolation(
      ruleCode.UnitLimitExceeded,
      'The enrollment would take the student over their unit limit for the term.',
      { limit: limit / 10, units: tenths / 10 },
    );
  }
};

/** The guards, then the seven checks, in order. The first that fails is the one thrown. */
export const requireEnrollable = async (tx: Transaction, candidate: Candidate): Promise<void> => {
  requireActiveStudent(candidate);
  await requireNoSeatInSubject(tx, candidate);

  await requireCleared(tx, candidate);
  const placement = await requirePlacement(tx, candidate);
  await requireRequisites(tx, candidate, placement.id);
  await requireNoConflict(tx, candidate);
  await requireFreeSeat(tx, candidate);
  await requireWithinLimit(tx, candidate, placement.curriculumId);
};
