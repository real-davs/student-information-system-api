import { Module } from '@nestjs/common';
import { EvaluationNotePolicy } from './evaluation-note.policy.js';
import { EvaluationNotesController } from './evaluation-notes.controller.js';
import { EvaluationNotesRepository } from './evaluation-notes.repository.js';
import { EvaluationNotesService } from './evaluation-notes.service.js';

@Module({
  controllers: [EvaluationNotesController],
  providers: [EvaluationNotePolicy, EvaluationNotesService, EvaluationNotesRepository],
})
export class EvaluationNotesModule {}
