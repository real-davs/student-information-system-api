import z from 'zod';

export const createDepartmentSchema = z.object({
  code: z.string().trim().min(1).max(20),
  // The full name: an abbreviation such as "DIT" belongs in `code`.
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((name) => name.includes(' '), 'Use the full name, not an abbreviation'),
  officeLocation: z.string().trim().min(1).max(255).nullish(),
});

export type CreateDepartmentDto = z.infer<typeof createDepartmentSchema>;
