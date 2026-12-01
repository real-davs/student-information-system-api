import z from 'zod';

export const createRequirementSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).nullish(),
  isRequired: z.boolean().optional(),
});

export type CreateRequirementDto = z.infer<typeof createRequirementSchema>;
