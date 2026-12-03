import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { EnrollmentStatusPolicy } from './enrollment-status.policy.js';
import { EnrollmentStatusService } from './enrollment-status.service.js';
import { enrollmentStatus } from './entities/enrollment-status.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('students/:studentId/enrollment-status')
export class EnrollmentStatusController {
  constructor(private readonly enrollmentStatusService: EnrollmentStatusService) {}

  /** Whether the student is cleared to enroll, and what is missing. */
  @ApiOkResponse({ standardSchema: enrollmentStatus })
  @Get()
  @Can(EnrollmentStatusPolicy, 'read')
  findOne(@Param('studentId') studentId: string) {
    return this.enrollmentStatusService.findOne(studentId);
  }
}
