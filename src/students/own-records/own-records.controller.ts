import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse } from '@nestjs/swagger';
import z from 'zod';
import type { ListQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApiValidationError, paginated } from '../../openapi/responses.js';
import { enrollmentStatus } from '../enrollment-status/entities/enrollment-status.entity.js';
import { studentRequirementsList } from '../student-requirements/student-requirements.list.js';
import { type OwnScheduleQueryDto, ownScheduleQuerySchema } from './dto/own-schedule-query.dto.js';
import {
  ownAttendance,
  ownCurriculum,
  ownGrade,
  ownRequirement,
  ownScheduledClass,
} from './entities/own-records.entity.js';
import { OwnRecordsPolicy } from './own-records.policy.js';
import { OwnRecordsService } from './own-records.service.js';

/** What students read about themselves. Registered before the `students/:studentId` routes. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('students/me')
export class OwnRecordsController {
  constructor(private readonly ownRecordsService: OwnRecordsService) {}

  @ApiOkResponse({ standardSchema: z.array(ownScheduledClass) })
  @ApiValidationError()
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('schedule')
  @Can(OwnRecordsPolicy, 'schedule')
  schedule(
    @Query({ schema: ownScheduleQuerySchema }) query: OwnScheduleQueryDto,
    @CurrentUser() caller: User,
  ) {
    return this.ownRecordsService.schedule(caller, query);
  }

  /** A grade shows only once its teacher has submitted it. */
  @ApiOkResponse({ standardSchema: z.array(ownGrade) })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('grades')
  @Can(OwnRecordsPolicy, 'grades')
  grades(@CurrentUser() caller: User) {
    return this.ownRecordsService.grades(caller);
  }

  @ApiOkResponse({ standardSchema: z.array(ownAttendance) })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('attendance')
  @Can(OwnRecordsPolicy, 'attendance')
  attendance(@CurrentUser() caller: User) {
    return this.ownRecordsService.attendance(caller);
  }

  @ApiOkResponse({ standardSchema: paginated(ownRequirement) })
  @ApiValidationError()
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('requirements')
  @Can(OwnRecordsPolicy, 'requirements')
  requirements(
    @Query({ schema: studentRequirementsList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.ownRecordsService.requirements(caller, query);
  }

  @ApiOkResponse({ standardSchema: enrollmentStatus })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('enrollment-status')
  @Can(OwnRecordsPolicy, 'enrollmentStatus')
  enrollmentStatus(@CurrentUser() caller: User) {
    return this.ownRecordsService.enrollmentStatus(caller);
  }

  @ApiOkResponse({ standardSchema: ownCurriculum })
  @ApiNotFoundResponse({ description: 'The account has no such record.' })
  @Get('curriculum')
  @Can(OwnRecordsPolicy, 'curriculum')
  curriculum(@CurrentUser() caller: User) {
    return this.ownRecordsService.curriculum(caller);
  }
}
