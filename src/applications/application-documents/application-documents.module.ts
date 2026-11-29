import { Module } from '@nestjs/common';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { ApplicationDocumentsController } from './application-documents.controller.js';
import { ApplicationDocumentsRepository } from './application-documents.repository.js';
import { ApplicationDocumentsService } from './application-documents.service.js';

@Module({
  controllers: [ApplicationDocumentsController],
  providers: [
    ApplicationDocumentPolicy,
    ApplicationDocumentsService,
    ApplicationDocumentsRepository,
  ],
})
export class ApplicationDocumentsModule {}
