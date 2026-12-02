import z from 'zod';

export const evaluationNote = z
  .object({
    id: z.uuid(),
    applicationId: z.uuid(),
    authorId: z.uuid(),
    /** The author's name, as it is now. */
    authorName: z.string(),
    body: z.string().max(5000),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'EvaluationNote' });

export type EvaluationNote = z.infer<typeof evaluationNote>;
