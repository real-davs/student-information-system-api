import { Module } from '@nestjs/common';
import { CurriculaController } from './curricula.controller.js';
import { CurriculaRepository } from './curricula.repository.js';
import { CurriculaService } from './curricula.service.js';
import { CurriculumPolicy } from './curriculum.policy.js';
import { CurriculumSubjectPolicy } from './subjects/curriculum-subject.policy.js';
import { CurriculumSubjectsController } from './subjects/curriculum-subjects.controller.js';
import { CurriculumSubjectsRepository } from './subjects/curriculum-subjects.repository.js';
import { CurriculumSubjectsService } from './subjects/curriculum-subjects.service.js';

@Module({
  controllers: [CurriculaController, CurriculumSubjectsController],
  providers: [
    CurriculumPolicy,
    CurriculumSubjectPolicy,
    CurriculaService,
    CurriculaRepository,
    CurriculumSubjectsService,
    CurriculumSubjectsRepository,
  ],
  exports: [CurriculaRepository],
})
export class CurriculaModule {}
