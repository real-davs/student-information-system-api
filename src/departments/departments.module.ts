import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { DepartmentPolicy } from './department.policy.js';
import { DepartmentsController } from './departments.controller.js';
import { DepartmentsRepository } from './departments.repository.js';
import { DepartmentsService } from './departments.service.js';

@Module({
  imports: [FilesModule],
  controllers: [DepartmentsController],
  providers: [DepartmentPolicy, DepartmentsService, DepartmentsRepository],
  exports: [DepartmentsRepository],
})
export class DepartmentsModule {}
