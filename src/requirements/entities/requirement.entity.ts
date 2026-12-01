import z from 'zod';

export const requirement = z
  .object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    /** Only active, required items are added to new students and judged for clearance. */
    isRequired: z.boolean(),
    deactivatedAt: z.iso.datetime().nullable(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Requirement' });

export type Requirement = z.infer<typeof requirement>;
