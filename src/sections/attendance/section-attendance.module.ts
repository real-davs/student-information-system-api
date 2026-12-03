import { Module } from '@nestjs/common';
import { AttendancePolicy } from './attendance.policy.js';
import { SectionAttendanceController } from './section-attendance.controller.js';
import { SectionAttendanceRepository } from './section-attendance.repository.js';
import { SectionAttendanceService } from './section-attendance.service.js';

@Module({
  controllers: [SectionAttendanceController],
  providers: [AttendancePolicy, SectionAttendanceService, SectionAttendanceRepository],
})
export class SectionAttendanceModule {}
