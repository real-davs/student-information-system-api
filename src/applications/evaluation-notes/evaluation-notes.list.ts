import { evaluationNotes } from '../../database/schemas/applications/evaluation-note.js';
import { defineList } from '../../lib/list-query.js';

/** `GET /applications/:id/notes`: one application's, newest first. */
export const evaluationNotesList = defineList({
  sort: { createdAt: evaluationNotes.createdAt },
  defaultSort: '-createdAt',
  tiebreaker: evaluationNotes.id,
});
