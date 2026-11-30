import { Module } from '@nestjs/common';
import { CoursePolicy } from './course.policy.js';
import { CoursesController } from './courses.controller.js';
import { CoursesRepository } from './courses.repository.js';
import { CoursesService } from './courses.service.js';

@Module({
  controllers: [CoursesController],
  providers: [CoursePolicy, CoursesService, CoursesRepository],
  exports: [CoursesRepository],
})
export class CoursesModule {}
