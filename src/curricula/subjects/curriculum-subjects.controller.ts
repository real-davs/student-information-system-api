import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import z from 'zod';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { ApiConflict, ApiRuleViolations, ApiValidationError } from '../../openapi/responses.js';
import { CurriculumSubjectPolicy } from './curriculum-subject.policy.js';
import { CurriculumSubjectsService } from './curriculum-subjects.service.js';
import {
  type CreateCurriculumSubjectDto,
  createCurriculumSubjectSchema,
} from './dto/create-curriculum-subject.dto.js';
import { type CreateRequisiteDto, createRequisiteSchema } from './dto/create-requisite.dto.js';
import {
  type UpdateCurriculumSubjectDto,
  updateCurriculumSubjectSchema,
} from './dto/update-curriculum-subject.dto.js';
import { curriculumSubject } from './entities/curriculum-subject.entity.js';

/** A curriculum's subjects and their requisites. Only a draft's can change. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('curricula/:id/subjects')
export class CurriculumSubjectsController {
  constructor(private readonly service: CurriculumSubjectsService) {}

  /** In curriculum order: year, then term. */
  @ApiOkResponse({ standardSchema: z.object({ data: z.array(curriculumSubject) }) })
  @Get()
  @Can(CurriculumSubjectPolicy, 'view')
  async findAll(@Param('id') id: string) {
    return { data: await this.service.findAll(id) };
  }

  @ApiOkResponse({ standardSchema: curriculumSubject })
  @Get(':curriculumSubjectId')
  @Can(CurriculumSubjectPolicy, 'view')
  findOne(@Param('id') id: string, @Param('curriculumSubjectId') curriculumSubjectId: string) {
    return this.service.findOne(id, curriculumSubjectId);
  }

  /** The subject must be active and not already in the curriculum. */
  @ApiCreatedResponse({ standardSchema: curriculumSubject })
  @ApiValidationError()
  @ApiRuleViolations(
    ruleCode.CurriculumLocked,
    ruleCode.CurriculumNotDraft,
    ruleCode.RecordDeactivated,
  )
  @ApiConflict()
  @Post()
  @Can(CurriculumSubjectPolicy, 'create')
  create(
    @Param('id') id: string,
    @Body({ schema: createCurriculumSubjectSchema }) dto: CreateCurriculumSubjectDto,
  ) {
    return this.service.create(id, dto);
  }

  @ApiOkResponse({ standardSchema: curriculumSubject })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.CurriculumLocked, ruleCode.CurriculumNotDraft)
  @Patch(':curriculumSubjectId')
  @Can(CurriculumSubjectPolicy, 'update')
  update(
    @Param('id') id: string,
    @Param('curriculumSubjectId') curriculumSubjectId: string,
    @Body({ schema: updateCurriculumSubjectSchema }) dto: UpdateCurriculumSubjectDto,
  ) {
    return this.service.update(id, curriculumSubjectId, dto);
  }

  /** Refused while another subject requires it. */
  @ApiOkResponse()
  @ApiRuleViolations(
    ruleCode.CurriculumLocked,
    ruleCode.CurriculumNotDraft,
    ruleCode.CurriculumSubjectRequired,
  )
  @Delete(':curriculumSubjectId')
  @Can(CurriculumSubjectPolicy, 'delete')
  remove(@Param('id') id: string, @Param('curriculumSubjectId') curriculumSubjectId: string) {
    return this.service.remove(id, curriculumSubjectId);
  }

  /**
   * Makes the subject require another curriculum subject. Invalid: one from
   * another curriculum, itself, two subjects already linked, or a prerequisite
   * cycle.
   */
  @ApiCreatedResponse({ standardSchema: curriculumSubject })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.CurriculumLocked, ruleCode.CurriculumNotDraft)
  @Post(':curriculumSubjectId/requisites')
  @Can(CurriculumSubjectPolicy, 'update')
  addRequisite(
    @Param('id') id: string,
    @Param('curriculumSubjectId') curriculumSubjectId: string,
    @Body({ schema: createRequisiteSchema }) dto: CreateRequisiteDto,
  ) {
    return this.service.addRequisite(id, curriculumSubjectId, dto);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.CurriculumLocked, ruleCode.CurriculumNotDraft)
  @Delete(':curriculumSubjectId/requisites/:requisiteId')
  @Can(CurriculumSubjectPolicy, 'update')
  removeRequisite(
    @Param('id') id: string,
    @Param('curriculumSubjectId') curriculumSubjectId: string,
    @Param('requisiteId') requisiteId: string,
  ) {
    return this.service.removeRequisite(id, curriculumSubjectId, requisiteId);
  }
}
