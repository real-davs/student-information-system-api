import z from 'zod';

/**
 * What an audit entry records: a plain create, update or delete, or a named
 * action. Features reuse these rather than inventing their own spelling.
 */
export const auditEvent = {
  Created: 'created',
  Updated: 'updated',
  Deleted: 'deleted',
  // Lifecycle
  Restored: 'restored',
  ForceDeleted: 'force-deleted',
  Activated: 'activated',
  Deactivated: 'deactivated',
  // Accounts and catalog
  RolesAssigned: 'roles-assigned',
  HeadAssigned: 'head-assigned',
  CurrentSet: 'current-set',
  CurrentUnset: 'current-unset',
  Proposed: 'proposed',
  Published: 'published',
  ReturnedToDraft: 'returned-to-draft',
  // Admissions
  Submitted: 'submitted',
  ReviewStarted: 'review-started',
  Decided: 'decided',
  Admitted: 'admitted',
  Verified: 'verified',
  Rejected: 'rejected',
  // Students
  CurriculumChanged: 'curriculum-changed',
  ConsentRecorded: 'consent-recorded',
  // Enrollment and faculty
  TeacherAssigned: 'teacher-assigned',
  Enrolled: 'enrolled',
  ReEnrolled: 're-enrolled',
  Dropped: 'dropped',
  GradesSaved: 'grades-saved',
  GradesSubmitted: 'grades-submitted',
  GradesUnlocked: 'grades-unlocked',
  AttendanceRecorded: 'attendance-recorded',
} as const;

const AuditEventEnum = z.enum(auditEvent);

export type AuditEventEnum = z.infer<typeof AuditEventEnum>;
