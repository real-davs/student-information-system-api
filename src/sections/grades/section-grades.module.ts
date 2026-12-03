import { Module } from '@nestjs/common';
import { GradePolicy } from './grade.policy.js';
import { SectionGradesController } from './section-grades.controller.js';
import { SectionGradesRepository } from './section-grades.repository.js';
import { SectionGradesService } from './section-grades.service.js';

@Module({
  controllers: [SectionGradesController],
  providers: [GradePolicy, SectionGradesService, SectionGradesRepository],
})
export class SectionGradesModule {}
