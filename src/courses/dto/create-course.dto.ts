import z from 'zod';

export const createCourseSchema = z.object({
  departmentId: z.uuid(),
  code: z.string().trim().min(1).max(20),
  // The full name: an abbreviation such as "BSCS" belongs in `code`.
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((name) => name.includes(' '), 'Use the full name, not an abbreviation'),
});

export type CreateCourseDto = z.infer<typeof createCourseSchema>;
