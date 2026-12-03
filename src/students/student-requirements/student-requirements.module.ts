import { Module } from '@nestjs/common';
import { FilesModule } from '../../files/files.module.js';
import { StudentRequirementPolicy } from './student-requirement.policy.js';
import { StudentRequirementsController } from './student-requirements.controller.js';
import { StudentRequirementsRepository } from './student-requirements.repository.js';
import { StudentRequirementsService } from './student-requirements.service.js';

@Module({
  imports: [FilesModule],
  controllers: [StudentRequirementsController],
  providers: [StudentRequirementPolicy, StudentRequirementsService, StudentRequirementsRepository],
  exports: [StudentRequirementsRepository],
})
export class StudentRequirementsModule {}
