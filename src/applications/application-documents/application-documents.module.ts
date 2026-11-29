import { ApplicationDocumentPolicy } from "./application-document.policy.js";
import { Module } from "@nestjs/common";
import { ApplicationDocumentsController } from "./application-documents.controller.js";
import { ApplicationDocumentsService } from "./application-documents.service.js";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";

@Module({
  controllers: [ApplicationDocumentsController],
  providers: [
    ApplicationDocumentPolicy,
    ApplicationDocumentsService,
    ApplicationDocumentsRepository,
  ],
})
export class ApplicationDocumentsModule {}
