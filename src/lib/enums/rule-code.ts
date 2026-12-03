import z from 'zod';

/**
 * Stable codes for business-rule 409s. Apps map a code to their own message and
 * never parse the message text. Changing a code needs a new API version.
 */
export const ruleCode = {
  // Profiles and applications
  ProfileLocked: 'profile-locked',
  ApplicantProfileMissing: 'applicant-profile-missing',
  ApplicationNotDraft: 'application-not-draft',
  ApplicationNotSubmitted: 'application-not-submitted',
  ApplicationDecided: 'application-decided',
  ReplacementNotAllowed: 'replacement-not-allowed',
  // Decisions
  AlreadyAdmitted: 'already-admitted',
  AlreadyWaitlisted: 'already-waitlisted',
  ApplicationRejected: 'application-rejected',
  DocumentsNotVerified: 'documents-not-verified',
  NoPublishedCurriculum: 'no-published-curriculum',
  // Catalog
  RecordDeactivated: 'record-deactivated',
  RecordNotDeleted: 'record-not-deleted',
  TermIsCurrent: 'term-is-current',
  HeadNotInDepartment: 'head-not-in-department',
  UseAssignHead: 'use-assign-head',
  // Curricula
  CurriculumLocked: 'curriculum-locked',
  CurriculumNotDraft: 'curriculum-not-draft',
  CurriculumNotProposed: 'curriculum-not-proposed',
  CurriculumEmpty: 'curriculum-empty',
  CurriculumSubjectRequired: 'curriculum-subject-required',
  // Students and enrollment
  ConsentAlreadyRecorded: 'consent-already-recorded',
  NotCleared: 'not-cleared',
  NotInCurriculum: 'not-in-curriculum',
  PrerequisiteNotMet: 'prerequisite-not-met',
  CorequisiteNotMet: 'corequisite-not-met',
  ScheduleConflict: 'schedule-conflict',
  SectionFull: 'section-full',
  UnitLimitExceeded: 'unit-limit-exceeded',
  AlreadyEnrolled: 'already-enrolled',
  AlreadyDropped: 'already-dropped',
  // Faculty
  GradesLocked: 'grades-locked',
  GradesMissing: 'grades-missing',
  AttendanceIncomplete: 'attendance-incomplete',
  // Accounts
  LastAdmin: 'last-admin',
  CannotDeactivateSelf: 'cannot-deactivate-self',
  EmailNotVerified: 'email-not-verified',
  EmailAlreadyVerified: 'email-already-verified',
} as const;

const RuleCodeEnum = z.enum(ruleCode);

export type RuleCodeEnum = z.infer<typeof RuleCodeEnum>;
