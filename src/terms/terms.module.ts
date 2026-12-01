import { Module } from '@nestjs/common';
import { TermPolicy } from './term.policy.js';
import { TermsController } from './terms.controller.js';
import { TermsRepository } from './terms.repository.js';
import { TermsService } from './terms.service.js';

@Module({
  controllers: [TermsController],
  providers: [TermPolicy, TermsService, TermsRepository],
  exports: [TermsRepository],
})
export class TermsModule {}
