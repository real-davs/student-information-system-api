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
import { type CreateSubjectDto, createSubjectSchema } from './dto/create-subject.dto.js';
import { type UpdateSubjectDto, updateSubjectSchema } from './dto/update-subject.dto.js';
import { subject } from './entities/subject.entity.js';
import { SubjectPolicy } from './subject.policy.js';
import { subjectsList } from './subjects.list.js';
import { SubjectsService } from './subjects.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjectsService: SubjectsService) {}

  @ApiCreatedResponse({ standardSchema: subject })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Post()
  @Can(SubjectPolicy, 'create')
  create(@Body({ schema: createSubjectSchema }) createSubjectDto: CreateSubjectDto) {
    return this.subjectsService.create(createSubjectDto);
  }

  @ApiOkResponse({ standardSchema: paginated(subject) })
  @ApiValidationError()
  @Get()
  @Can(SubjectPolicy, 'view')
  findAll(@Query({ schema: subjectsList.schema }) query: ListQuery) {
    return this.subjectsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: subject })
  @Get(':id')
  @Can(SubjectPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.subjectsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: subject })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Patch(':id')
  @Can(SubjectPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateSubjectSchema }) updateSubjectDto: UpdateSubjectDto,
  ) {
    return this.subjectsService.update(id, updateSubjectDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(SubjectPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.subjectsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: subject })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(SubjectPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.subjectsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(SubjectPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.subjectsService.forceDelete(id);
  }

  @ApiOkResponse({ standardSchema: subject })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(SubjectPolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.subjectsService.activate(id);
  }

  @ApiOkResponse({ standardSchema: subject })
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(SubjectPolicy, 'deactivate')
  deactivate(@Param('id') id: string) {
    return this.subjectsService.deactivate(id);
  }
}
