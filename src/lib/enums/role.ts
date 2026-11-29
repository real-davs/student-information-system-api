import z from 'zod';

export const role = {
  Applicant: 'applicant',
  Registrar: 'registrar',
  Student: 'student',
  Teacher: 'teacher',
  Admin: 'admin',
} as const;

const RoleEnum = z.enum(role);

export type RoleEnum = z.infer<typeof RoleEnum>;
