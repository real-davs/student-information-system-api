import { Module } from '@nestjs/common';
import { ApplicantPolicy } from './applicant.policy.js';
import { ApplicantsController } from './applicants.controller.js';
import { ApplicantsRepository } from './applicants.repository.js';
import { ApplicantsService } from './applicants.service.js';

@Module({
  controllers: [ApplicantsController],
  providers: [ApplicantPolicy, ApplicantsService, ApplicantsRepository],
})
export class ApplicantsModule {}
