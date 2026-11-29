import z from 'zod';
import { namePartsSchema } from '../../lib/utils.js';

const nameFields = ['firstName', 'middleName', 'lastName', 'suffix'] as const;

// The name is stored whole, so changing any part means sending the first and
// last names to rebuild it.
export const updateUserSchema = namePartsSchema
  .partial()
  .extend({ email: z.email().optional() })
  .superRefine((body, ctx) => {
    if (nameFields.every((field) => body[field] === undefined)) return;

    for (const field of ['firstName', 'lastName'] as const) {
      if (body[field] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'Required when changing the name.',
        });
      }
    }
  });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
