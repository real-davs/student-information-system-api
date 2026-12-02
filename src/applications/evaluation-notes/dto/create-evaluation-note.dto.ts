import z from 'zod';

/** The application and the author come from the route and the session. */
export const createEvaluationNoteSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export type CreateEvaluationNoteDto = z.infer<typeof createEvaluationNoteSchema>;
