import z from 'zod';

/** The short type names of records the audit log describes. */
export const auditSubjectType = {
  User: 'user',
  Applicant: 'applicant',
  Application: 'application',
  ApplicationDocument: 'application-document',
  EvaluationNote: 'evaluation-note',
  Department: 'department',
  Course: 'course',
  Subject: 'subject',
  Term: 'term',
  Curriculum: 'curriculum',
  CurriculumSubject: 'curriculum-subject',
  CurriculumRequisite: 'curriculum-requisite',
  Teacher: 'teacher',
  Requirement: 'requirement',
  Section: 'section',
  ClassAnnouncement: 'class-announcement',
  Enrollment: 'enrollment',
  LoadOverride: 'load-override',
  Student: 'student',
  StudentRequirement: 'student-requirement',
  RequirementUpload: 'requirement-upload',
  RequirementReview: 'requirement-review',
} as const;

const AuditSubjectTypeEnum = z.enum(auditSubjectType);

export type AuditSubjectTypeEnum = z.infer<typeof AuditSubjectTypeEnum>;
