import { Module } from '@nestjs/common';
import { ApplicationStatusMailer } from './application-status/application-status.mailer.js';
import { ApplicationPolicy } from './application.policy.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsRepository } from './applications.repository.js';
import { ApplicationsService } from './applications.service.js';

@Module({
  controllers: [ApplicationsController],
  providers: [
    ApplicationPolicy,
    ApplicationsService,
    ApplicationsRepository,
    ApplicationStatusMailer,
  ],
  exports: [ApplicationStatusMailer],
})
export class ApplicationsModule {}
