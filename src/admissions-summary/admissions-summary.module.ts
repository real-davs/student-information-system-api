import { Module } from '@nestjs/common';
import { AdmissionsSummaryController } from './admissions-summary.controller.js';
import { AdmissionsSummaryPolicy } from './admissions-summary.policy.js';
import { AdmissionsSummaryRepository } from './admissions-summary.repository.js';
import { AdmissionsSummaryService } from './admissions-summary.service.js';

@Module({
  controllers: [AdmissionsSummaryController],
  providers: [AdmissionsSummaryPolicy, AdmissionsSummaryService, AdmissionsSummaryRepository],
})
export class AdmissionsSummaryModule {}
