import { Module } from '@nestjs/common';
import { EnrollmentStatusController } from './enrollment-status.controller.js';
import { EnrollmentStatusPolicy } from './enrollment-status.policy.js';
import { EnrollmentStatusRepository } from './enrollment-status.repository.js';
import { EnrollmentStatusService } from './enrollment-status.service.js';

@Module({
  controllers: [EnrollmentStatusController],
  providers: [EnrollmentStatusPolicy, EnrollmentStatusService, EnrollmentStatusRepository],
  exports: [EnrollmentStatusRepository],
})
export class EnrollmentStatusModule {}
