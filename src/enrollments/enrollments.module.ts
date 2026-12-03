import { Module } from '@nestjs/common';
import { EnrollmentPolicy } from './enrollment.policy.js';
import { EnrollmentsController } from './enrollments.controller.js';
import { EnrollmentsRepository } from './enrollments.repository.js';
import { EnrollmentsService } from './enrollments.service.js';

@Module({
  controllers: [EnrollmentsController],
  providers: [EnrollmentPolicy, EnrollmentsService, EnrollmentsRepository],
})
export class EnrollmentsModule {}
