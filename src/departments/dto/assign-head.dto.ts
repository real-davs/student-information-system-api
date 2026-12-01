import z from 'zod';

/** The account of a teacher in the department. */
export const assignHeadSchema = z.object({ headUserId: z.uuid() });

export type AssignHeadDto = z.infer<typeof assignHeadSchema>;
