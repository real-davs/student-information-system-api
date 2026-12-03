import { Module } from '@nestjs/common';
import { EnrollmentStatusModule } from '../enrollment-status/enrollment-status.module.js';
import { StudentRequirementsModule } from '../student-requirements/student-requirements.module.js';
import { StudentsModule } from '../students.module.js';
import { OwnRecordsController } from './own-records.controller.js';
import { OwnRecordsPolicy } from './own-records.policy.js';
import { OwnRecordsRepository } from './own-records.repository.js';
import { OwnRecordsService } from './own-records.service.js';

@Module({
  imports: [StudentsModule, StudentRequirementsModule, EnrollmentStatusModule],
  controllers: [OwnRecordsController],
  providers: [OwnRecordsPolicy, OwnRecordsService, OwnRecordsRepository],
})
export class OwnRecordsModule {}
