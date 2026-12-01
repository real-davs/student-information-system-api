import { Module } from '@nestjs/common';
import { RequirementPolicy } from './requirement.policy.js';
import { RequirementsController } from './requirements.controller.js';
import { RequirementsRepository } from './requirements.repository.js';
import { RequirementsService } from './requirements.service.js';

@Module({
  controllers: [RequirementsController],
  providers: [RequirementPolicy, RequirementsService, RequirementsRepository],
  exports: [RequirementsRepository],
})
export class RequirementsModule {}
