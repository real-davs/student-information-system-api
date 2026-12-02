import z from 'zod';

/** A student is never deleted; one who leaves becomes inactive or graduated. */
export const studentStatus = {
  Active: 'active',
  Inactive: 'inactive',
  Graduated: 'graduated',
} as const;

export const StudentStatusEnum = z.enum(studentStatus);

export type StudentStatusEnum = z.infer<typeof StudentStatusEnum>;
