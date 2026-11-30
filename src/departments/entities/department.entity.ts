import z from 'zod';

export const departmentHead = z
  .object({ id: z.uuid(), name: z.string() })
  .meta({ id: 'DepartmentHead' });

export type DepartmentHead = z.infer<typeof departmentHead>;

export const department = z
  .object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    headUserId: z.uuid().nullable(),
    officeLocation: z.string().nullable(),
    /** The logo itself is fetched through `GET /departments/:id/logo`. */
    hasLogo: z.boolean(),
    deactivatedAt: z.iso.datetime().nullable(),
    deletedAt: z.iso.datetime().nullable(),
    head: departmentHead
      .nullable()
      .optional()
      .describe('With include=head on lists; always on GET /departments/{id}.'),
  })
  .meta({ id: 'Department' });

export type Department = z.infer<typeof department>;
