import { Module } from '@nestjs/common';
import { RequirementRemindersJob } from './requirement-reminders.job.js';
import { RequirementRemindersRepository } from './requirement-reminders.repository.js';
import { RequirementRemindersService } from './requirement-reminders.service.js';

@Module({
  providers: [RequirementRemindersJob, RequirementRemindersService, RequirementRemindersRepository],
})
export class RequirementRemindersModule {}
