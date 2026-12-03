import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNotFoundResponse,
} from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { type CreateTeacherDto, createTeacherSchema } from './dto/create-teacher.dto.js';
import { type UpdateTeacherDto, updateTeacherSchema } from './dto/update-teacher.dto.js';
import { teacher } from './entities/teacher.entity.js';
import { TeacherPolicy } from './teacher.policy.js';
import { teachersList } from './teachers.list.js';
import { TeachersService } from './teachers.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('teachers')
export class TeachersController {
  constructor(private readonly teachersService: TeachersService) {}

  @ApiCreatedResponse({ standardSchema: teacher })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated, ruleCode.UseAssignHead)
  @ApiConflict()
  @Post()
  @Can(TeacherPolicy, 'create')
  create(@Body({ schema: createTeacherSchema }) createTeacherDto: CreateTeacherDto) {
    return this.teachersService.create(createTeacherDto);
  }

  @ApiOkResponse({ standardSchema: paginated(teacher) })
  @ApiValidationError()
  @Get()
  @Can(TeacherPolicy, 'view')
  findAll(@Query({ schema: teachersList.schema }) query: ListQuery, @CurrentUser() caller: User) {
    return this.teachersService.findAll(query, caller);
  }

  // Before `:id`, which would take "me" as an id.
  @ApiOkResponse({ standardSchema: teacher })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('me')
  @Can(TeacherPolicy, 'viewOwn')
  me(@CurrentUser() caller: User) {
    return this.teachersService.me(caller);
  }

  @ApiOkResponse({ standardSchema: teacher })
  @Get(':id')
  @Can(TeacherPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.teachersService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: teacher })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated, ruleCode.UseAssignHead)
  @ApiConflict()
  @Patch(':id')
  @Can(TeacherPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateTeacherSchema }) updateTeacherDto: UpdateTeacherDto,
  ) {
    return this.teachersService.update(id, updateTeacherDto);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.CannotDeactivateSelf)
  @Delete(':id')
  @Can(TeacherPolicy, 'delete')
  remove(@Param('id') id: string, @CurrentUser() caller: User) {
    return this.teachersService.remove(id, caller);
  }

  @ApiOkResponse({ standardSchema: teacher })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(TeacherPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.teachersService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(TeacherPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.teachersService.forceDelete(id);
  }

  @ApiOkResponse({ standardSchema: teacher })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(TeacherPolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.teachersService.activate(id);
  }

  @ApiOkResponse({ standardSchema: teacher })
  @ApiRuleViolations(ruleCode.CannotDeactivateSelf)
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(TeacherPolicy, 'deactivate')
  deactivate(@Param('id') id: string, @CurrentUser() caller: User) {
    return this.teachersService.deactivate(id, caller);
  }
}
