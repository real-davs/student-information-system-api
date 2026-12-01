import z from 'zod';

/**
 * A teacher's position in their department; null means regular faculty. The
 * order is the department tree's. `department-head` is set only by assign-head.
 */
export const teacherPosition = {
  DepartmentHead: 'department-head',
  ProgramCoordinator: 'program-coordinator',
  ResearchCoordinator: 'research-coordinator',
  ExtensionCoordinator: 'extension-coordinator',
  PracticumCoordinator: 'practicum-coordinator',
  LaboratoryCustodian: 'laboratory-custodian',
} as const;

export const TeacherPositionEnum = z.enum(teacherPosition);

export type TeacherPositionEnum = z.infer<typeof TeacherPositionEnum>;
