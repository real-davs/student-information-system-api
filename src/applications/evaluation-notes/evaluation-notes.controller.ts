import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import { ApiValidationError, paginated } from '../../openapi/responses.js';
import {
  type CreateEvaluationNoteDto,
  createEvaluationNoteSchema,
} from './dto/create-evaluation-note.dto.js';
import { evaluationNote } from './entities/evaluation-note.entity.js';
import { EvaluationNotePolicy } from './evaluation-note.policy.js';
import { evaluationNotesList } from './evaluation-notes.list.js';
import { EvaluationNotesService } from './evaluation-notes.service.js';

/** The registrar's notes on an application. Append-only: no update or delete routes. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('applications/:applicationId/notes')
export class EvaluationNotesController {
  constructor(private readonly evaluationNotesService: EvaluationNotesService) {}

  @ApiCreatedResponse({ standardSchema: evaluationNote })
  @ApiValidationError()
  @Post()
  @Can(EvaluationNotePolicy, 'create')
  create(
    @Param('applicationId') applicationId: string,
    @Body({ schema: createEvaluationNoteSchema }) createEvaluationNoteDto: CreateEvaluationNoteDto,
  ) {
    return this.evaluationNotesService.create(applicationId, createEvaluationNoteDto);
  }

  @ApiOkResponse({ standardSchema: paginated(evaluationNote) })
  @ApiValidationError()
  @Get()
  @Can(EvaluationNotePolicy, 'read')
  findAll(
    @Param('applicationId') applicationId: string,
    @Query({ schema: evaluationNotesList.schema }) query: ListQuery,
  ) {
    return this.evaluationNotesService.findAll(applicationId, query);
  }
}
