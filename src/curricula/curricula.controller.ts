import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { curriculaList } from './curricula.list.js';
import { CurriculaService } from './curricula.service.js';
import { CurriculumPolicy } from './curriculum.policy.js';
import { type CreateCurriculumDto, createCurriculumSchema } from './dto/create-curriculum.dto.js';
import { type UpdateCurriculumDto, updateCurriculumSchema } from './dto/update-curriculum.dto.js';
import { curriculum } from './entities/curriculum.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('curricula')
export class CurriculaController {
  constructor(private readonly curriculaService: CurriculaService) {}

  /** A draft for an active course, one per course and intake year. */
  @ApiCreatedResponse({ standardSchema: curriculum })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Post()
  @Can(CurriculumPolicy, 'create')
  create(@Body({ schema: createCurriculumSchema }) createCurriculumDto: CreateCurriculumDto) {
    return this.curriculaService.create(createCurriculumDto);
  }

  @ApiOkResponse({ standardSchema: paginated(curriculum) })
  @ApiValidationError()
  @Get()
  @Can(CurriculumPolicy, 'view')
  findAll(@Query({ schema: curriculaList.schema }) query: ListQuery) {
    return this.curriculaService.findAll(query);
  }

  /** With its subjects and their requisites. */
  @ApiOkResponse({ standardSchema: curriculum })
  @Get(':id')
  @Can(CurriculumPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.curriculaService.findOne(id);
  }

  /** Only a draft can be edited. */
  @ApiOkResponse({ standardSchema: curriculum })
  @ApiValidationError()
  @ApiRuleViolations(
    ruleCode.CurriculumLocked,
    ruleCode.CurriculumNotDraft,
    ruleCode.RecordDeactivated,
  )
  @ApiConflict()
  @Patch(':id')
  @Can(CurriculumPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateCurriculumSchema }) updateCurriculumDto: UpdateCurriculumDto,
  ) {
    return this.curriculaService.update(id, updateCurriculumDto);
  }

  /** A hard delete of a draft or proposed curriculum, with its subjects and requisites. */
  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.CurriculumLocked)
  @Delete(':id')
  @Can(CurriculumPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.curriculaService.remove(id);
  }

  /** Draft to proposed. Needs at least one subject. */
  @ApiOkResponse({ standardSchema: curriculum })
  @ApiRuleViolations(ruleCode.CurriculumNotDraft, ruleCode.CurriculumEmpty)
  @Post(':id/propose')
  @HttpCode(200)
  @Can(CurriculumPolicy, 'propose')
  propose(@Param('id') id: string) {
    return this.curriculaService.propose(id);
  }

  /** Proposed back to draft, for changes. */
  @ApiOkResponse({ standardSchema: curriculum })
  @ApiRuleViolations(ruleCode.CurriculumNotProposed)
  @Post(':id/return-to-draft')
  @HttpCode(200)
  @Can(CurriculumPolicy, 'returnToDraft')
  returnToDraft(@Param('id') id: string) {
    return this.curriculaService.returnToDraft(id);
  }

  /** Proposed to published. A published curriculum is locked. */
  @ApiOkResponse({ standardSchema: curriculum })
  @ApiRuleViolations(ruleCode.CurriculumNotProposed)
  @Post(':id/publish')
  @HttpCode(200)
  @Can(CurriculumPolicy, 'publish')
  publish(@Param('id') id: string) {
    return this.curriculaService.publish(id);
  }
}
