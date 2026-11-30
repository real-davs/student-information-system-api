import z from 'zod';

export const subject = z
  .object({
    id: z.uuid(),
    departmentId: z
      .uuid()
      .nullable()
      .describe('Null for a shared subject, which appears under every department.'),
    code: z.string(),
    title: z.string(),
    lectureUnits: z.number(),
    laboratoryUnits: z.number(),
    /** Lecture plus laboratory. */
    units: z.number(),
    /** False for PE and NSTP, which don't count toward the unit limit. */
    countsTowardLoad: z.boolean(),
    deactivatedAt: z.iso.datetime().nullable(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Subject' });

export type Subject = z.infer<typeof subject>;
