import z from 'zod';

export const course = z
  .object({
    id: z.uuid(),
    departmentId: z.uuid(),
    code: z.string(),
    /** The full name, such as "Bachelor of Science in Computer Science". */
    name: z.string(),
    deactivatedAt: z.iso.datetime().nullable(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Course' });

export type Course = z.infer<typeof course>;
