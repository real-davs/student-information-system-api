import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiNotFoundResponse } from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError, paginated } from '../openapi/responses.js';
import { type ChangeCurriculumDto, changeCurriculumSchema } from './dto/change-curriculum.dto.js';
import { type RecordConsentDto, recordConsentSchema } from './dto/record-consent.dto.js';
import { type UpdateStudentDto, updateStudentSchema } from './dto/update-student.dto.js';
import { student } from './entities/student.entity.js';
import { StudentPolicy } from './student.policy.js';
import { studentsList } from './students.list.js';
import { StudentsService } from './students.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @ApiOkResponse({ standardSchema: paginated(student) })
  @ApiValidationError()
  @Get()
  @Can(StudentPolicy, 'view')
  findAll(@Query({ schema: studentsList.schema }) query: ListQuery, @CurrentUser() caller: User) {
    return this.studentsService.findAll(query, caller);
  }

  // Before `:id`, which would take "me" as an id.
  @ApiOkResponse({ standardSchema: student })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('me')
  @Can(StudentPolicy, 'viewOwn')
  me(@CurrentUser() caller: User) {
    return this.studentsService.me(caller);
  }

  @ApiOkResponse({ standardSchema: student })
  @Get(':id')
  @Can(StudentPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.studentsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: student })
  @ApiValidationError()
  @Patch(':id')
  @Can(StudentPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateStudentSchema }) updateStudentDto: UpdateStudentDto,
  ) {
    return this.studentsService.update(id, updateStudentDto);
  }

  @ApiOkResponse({ standardSchema: student })
  @ApiValidationError()
  @Post(':id/change-curriculum')
  @HttpCode(200)
  @Can(StudentPolicy, 'changeCurriculum')
  changeCurriculum(
    @Param('id') id: string,
    @Body({ schema: changeCurriculumSchema }) changeCurriculumDto: ChangeCurriculumDto,
    @CurrentUser() caller: User,
  ) {
    return this.studentsService.changeCurriculum(id, changeCurriculumDto, caller);
  }

  @ApiOkResponse({ standardSchema: student })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ConsentAlreadyRecorded)
  @Post(':id/consent')
  @HttpCode(200)
  @Can(StudentPolicy, 'consent')
  recordConsent(
    @Param('id') id: string,
    @Body({ schema: recordConsentSchema }) recordConsentDto: RecordConsentDto,
  ) {
    return this.studentsService.recordConsent(id, recordConsentDto);
  }
}
