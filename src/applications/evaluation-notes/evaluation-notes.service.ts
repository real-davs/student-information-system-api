import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateEvaluationNoteDto } from './dto/create-evaluation-note.dto.js';
import type { EvaluationNote } from './entities/evaluation-note.entity.js';
import { evaluationNotesList } from './evaluation-notes.list.js';
import { EvaluationNotesRepository } from './evaluation-notes.repository.js';

/** Who may read and write notes is the route's check (`EvaluationNotePolicy`). */
@Injectable()
export class EvaluationNotesService {
  constructor(
    private readonly evaluationNotesRepository: EvaluationNotesRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  create(applicationId: string, { body }: CreateEvaluationNoteDto): Promise<EvaluationNote> {
    return this.evaluationNotesRepository.create({
      applicationId,
      authorId: this.context.requireUser().id,
      body,
    });
  }

  async findAll(applicationId: string, query: ListQuery): Promise<Page<EvaluationNote>> {
    const user = this.context.requireUser();
    if (!(await this.evaluationNotesRepository.applicationExists(applicationId))) {
      throw new NotFoundException('Application not found');
    }

    return this.evaluationNotesRepository.findAll(
      applicationId,
      evaluationNotesList.window(query, user),
    );
  }
}
