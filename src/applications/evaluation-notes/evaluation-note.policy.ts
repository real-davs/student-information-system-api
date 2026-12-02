import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/**
 * Only the registrar reads and writes notes. Both are route abilities, so an
 * applicant is refused (403) before any lookup, even on their own application.
 */
@Policy()
export class EvaluationNotePolicy {
  read(user: User | null) {
    return can(user, 'evaluationNotes.view');
  }

  create(user: User | null) {
    return can(user, 'evaluationNotes.create');
  }
}
