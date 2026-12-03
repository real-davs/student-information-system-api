import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery, ShowQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { type AssignTeacherDto, assignTeacherSchema } from './dto/assign-teacher.dto.js';
import { type CreateSectionDto, createSectionSchema } from './dto/create-section.dto.js';
import { type UpdateSectionDto, updateSectionSchema } from './dto/update-section.dto.js';
import { section } from './entities/section.entity.js';
import { SectionPolicy } from './section.policy.js';
import { sectionsList } from './sections.list.js';
import { SectionsService } from './sections.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('sections')
export class SectionsController {
  constructor(private readonly sectionsService: SectionsService) {}

  @ApiCreatedResponse({ standardSchema: section })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Post()
  @Can(SectionPolicy, 'create')
  create(@Body({ schema: createSectionSchema }) createSectionDto: CreateSectionDto) {
    return this.sectionsService.create(createSectionDto);
  }

  @ApiOkResponse({ standardSchema: paginated(section) })
  @ApiValidationError()
  @Get()
  @Can(SectionPolicy, 'view')
  findAll(@Query({ schema: sectionsList.schema }) query: ListQuery, @CurrentUser() caller: User) {
    return this.sectionsService.findAll(query, caller);
  }

  @ApiOkResponse({ standardSchema: section })
  @ApiValidationError()
  @Get(':id')
  @Can(SectionPolicy, 'view')
  findOne(
    @Param('id') id: string,
    @Query({ schema: sectionsList.showSchema }) query: ShowQuery,
    @CurrentUser() caller: User,
  ) {
    return this.sectionsService.findOne(id, query, caller);
  }

  /** The schedules, when sent, replace every meeting. */
  @ApiOkResponse({ standardSchema: section })
  @ApiValidationError()
  @ApiConflict()
  @Patch(':id')
  @Can(SectionPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateSectionSchema }) updateSectionDto: UpdateSectionDto,
  ) {
    return this.sectionsService.update(id, updateSectionDto);
  }

  @ApiOkResponse({ standardSchema: section })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @Post(':id/assign-teacher')
  @HttpCode(200)
  @Can(SectionPolicy, 'assignTeacher')
  assignTeacher(
    @Param('id') id: string,
    @Body({ schema: assignTeacherSchema }) assignTeacherDto: AssignTeacherDto,
  ) {
    return this.sectionsService.assignTeacher(id, assignTeacherDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(SectionPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.sectionsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: section })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(SectionPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.sectionsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(SectionPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.sectionsService.forceDelete(id);
  }
}
