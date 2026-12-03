import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import type { User } from '../../users/entities/user.entity.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError } from '../../openapi/responses.js';
import { AttendancePolicy } from './attendance.policy.js';
import { type RecordAttendanceDto, recordAttendanceSchema } from './dto/record-attendance.dto.js';
import { attendanceDay, attendanceSummary } from './entities/section-attendance.entity.js';
import { SectionAttendanceService } from './section-attendance.service.js';

/** Only the section's teacher records. The registrar reads any section's. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('sections/:sectionId/attendance')
export class SectionAttendanceController {
  constructor(private readonly sectionAttendanceService: SectionAttendanceService) {}

  /** The term summary: the dates taken, and each enrolled student's counts. */
  @ApiOkResponse({ standardSchema: attendanceSummary })
  @Get()
  @Can(AttendancePolicy, 'read')
  summarize(@Param('sectionId') sectionId: string, @CurrentUser() caller: User) {
    return this.sectionAttendanceService.summarize(sectionId, caller);
  }

  @ApiOkResponse({ standardSchema: attendanceDay })
  @Get(':date')
  @Can(AttendancePolicy, 'read')
  findDay(
    @Param('sectionId') sectionId: string,
    @Param('date') date: string,
    @CurrentUser() caller: User,
  ) {
    return this.sectionAttendanceService.findDay(sectionId, date, caller);
  }

  /**
   * The first save for a date includes every enrolled student: `attendance-incomplete`
   * lists the `missing` enrollments. Later saves correct only the students they send.
   */
  @ApiOkResponse({ standardSchema: attendanceDay })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.AttendanceIncomplete)
  @Put(':date')
  @Can(AttendancePolicy, 'record')
  record(
    @Param('sectionId') sectionId: string,
    @Param('date') date: string,
    @Body({ schema: recordAttendanceSchema }) recordAttendanceDto: RecordAttendanceDto,
    @CurrentUser() caller: User,
  ) {
    return this.sectionAttendanceService.record(sectionId, date, recordAttendanceDto, caller);
  }
}
