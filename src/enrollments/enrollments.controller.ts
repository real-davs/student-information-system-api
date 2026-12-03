import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery, ShowQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError, paginated } from '../openapi/responses.js';
import { type CreateEnrollmentDto, createEnrollmentSchema } from './dto/create-enrollment.dto.js';
import { type DropEnrollmentDto, dropEnrollmentSchema } from './dto/drop-enrollment.dto.js';
import { EnrollmentPolicy } from './enrollment.policy.js';
import { enrollmentsList } from './enrollments.list.js';
import { EnrollmentsService } from './enrollments.service.js';
import { enrollment } from './entities/enrollment.entity.js';

/**
 * Students' seats in sections. Never updated or deleted: changing section is a
 * drop and a new enrollment. Students and teachers read only their own.
 */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  /** Enrolling again in a section the student dropped brings that enrollment back. */
  @ApiCreatedResponse({ standardSchema: enrollment })
  @ApiValidationError()
  @ApiRuleViolations(
    ruleCode.RecordDeactivated,
    ruleCode.AlreadyEnrolled,
    ruleCode.NotCleared,
    ruleCode.NotInCurriculum,
    ruleCode.PrerequisiteNotMet,
    ruleCode.CorequisiteNotMet,
    ruleCode.ScheduleConflict,
    ruleCode.SectionFull,
    ruleCode.UnitLimitExceeded,
  )
  @Post()
  @Can(EnrollmentPolicy, 'create')
  create(
    @Body({ schema: createEnrollmentSchema }) createEnrollmentDto: CreateEnrollmentDto,
    @CurrentUser() caller: User,
  ) {
    return this.enrollmentsService.create(createEnrollmentDto, caller);
  }

  @ApiOkResponse({ standardSchema: paginated(enrollment) })
  @ApiValidationError()
  @Get()
  @Can(EnrollmentPolicy, 'view')
  findAll(
    @Query({ schema: enrollmentsList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.enrollmentsService.findAll(query, caller);
  }

  @ApiOkResponse({ standardSchema: enrollment })
  @ApiValidationError()
  @Get(':id')
  @Can(EnrollmentPolicy, 'view')
  findOne(
    @Param('id') id: string,
    @Query({ schema: enrollmentsList.showSchema }) query: ShowQuery,
    @CurrentUser() caller: User,
  ) {
    return this.enrollmentsService.findOne(id, query, caller);
  }

  @ApiOkResponse({ standardSchema: enrollment })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.AlreadyDropped, ruleCode.GradesLocked)
  @Post(':id/drop')
  @HttpCode(200)
  @Can(EnrollmentPolicy, 'drop')
  drop(
    @Param('id') id: string,
    @Body({ schema: dropEnrollmentSchema }) dropEnrollmentDto: DropEnrollmentDto,
  ) {
    return this.enrollmentsService.drop(id, dropEnrollmentDto);
  }
}
