import type { evaluationNotes } from '../../database/schemas/applications/evaluation-note.js';
import type { EvaluationNote } from './entities/evaluation-note.entity.js';

export const toEvaluationNote = (
  { id, applicationId, authorId, body, createdAt }: typeof evaluationNotes.$inferSelect,
  authorName: string,
): EvaluationNote => ({
  id,
  applicationId,
  authorId,
  authorName,
  body,
  createdAt: createdAt.toISOString(),
});
