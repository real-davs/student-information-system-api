import { Module } from '@nestjs/common';
import { StudentPolicy } from './student.policy.js';
import { StudentsController } from './students.controller.js';
import { StudentsRepository } from './students.repository.js';
import { StudentsService } from './students.service.js';

@Module({
  controllers: [StudentsController],
  providers: [StudentPolicy, StudentsService, StudentsRepository],
  exports: [StudentsRepository],
})
export class StudentsModule {}
