import { Module } from '@nestjs/common';
import { SubjectPolicy } from './subject.policy.js';
import { SubjectsController } from './subjects.controller.js';
import { SubjectsRepository } from './subjects.repository.js';
import { SubjectsService } from './subjects.service.js';

@Module({
  controllers: [SubjectsController],
  providers: [SubjectPolicy, SubjectsService, SubjectsRepository],
  exports: [SubjectsRepository],
})
export class SubjectsModule {}
