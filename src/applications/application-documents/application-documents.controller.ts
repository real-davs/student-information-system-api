import type { StoredUpload } from '@nestjs/storage';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import { downloadLink } from '../../files/download-link.js';
import { acceptUpload, fileFolder, fileKind } from '../../files/file-kinds.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import {
  ApiUpload,
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../../openapi/responses.js';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { applicationDocumentsList } from './application-documents.list.js';
import { ApplicationDocumentsService } from './application-documents.service.js';
import {
  type CreateApplicationDocumentDto,
  createApplicationDocumentSchema,
} from './dto/create-application-document.dto.js';
import {
  type VerifyApplicationDocumentDto,
  verifyApplicationDocumentSchema,
} from './dto/verify-application-document.dto.js';
import { applicationDocument } from './entities/application-document.entity.js';

/** An application's documents. A document of another application is a 404. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('applications/:applicationId/documents')
export class ApplicationDocumentsController {
  constructor(private readonly applicationDocumentsService: ApplicationDocumentsService) {}

  @ApiCreatedResponse({ standardSchema: applicationDocument })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ReplacementNotAllowed, ruleCode.ApplicationDecided)
  @ApiUpload(fileKind.document)
  @Post()
  @Can(ApplicationDocumentPolicy, 'create')
  @UseInterceptors(acceptUpload(fileKind.document, fileFolder.applicationDocuments))
  create(
    @Param('applicationId') applicationId: string,
    @Body({ schema: createApplicationDocumentSchema })
    createApplicationDocumentDto: CreateApplicationDocumentDto,
    @UploadedFile() file: StoredUpload | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Attach the document as the "file" field');
    }
    return this.applicationDocumentsService.create(
      applicationId,
      createApplicationDocumentDto,
      file,
    );
  }

  @ApiOkResponse({ standardSchema: paginated(applicationDocument) })
  @ApiValidationError()
  @Get()
  @Can(ApplicationDocumentPolicy, 'read')
  findAll(
    @Param('applicationId') applicationId: string,
    @Query({ schema: applicationDocumentsList.schema }) query: ListQuery,
  ) {
    return this.applicationDocumentsService.findAll(applicationId, query);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @Get(':documentId')
  @Can(ApplicationDocumentPolicy, 'read')
  findOne(@Param('applicationId') applicationId: string, @Param('documentId') id: string) {
    return this.applicationDocumentsService.findOne(applicationId, id);
  }

  @ApiOkResponse({ standardSchema: downloadLink })
  @Get(':documentId/download')
  @Can(ApplicationDocumentPolicy, 'read')
  download(@Param('applicationId') applicationId: string, @Param('documentId') id: string) {
    return this.applicationDocumentsService.download(applicationId, id);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ApplicationDecided)
  @Post(':documentId/verify')
  @HttpCode(200)
  @Can(ApplicationDocumentPolicy, 'check')
  verify(
    @Param('applicationId') applicationId: string,
    @Param('documentId') id: string,
    @Body({ schema: verifyApplicationDocumentSchema })
    verifyApplicationDocumentDto: VerifyApplicationDocumentDto,
  ) {
    return this.applicationDocumentsService.verify(applicationId, id, verifyApplicationDocumentDto);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.ApplicationNotDraft, ruleCode.ApplicationDecided)
  @Delete(':documentId')
  @Can(ApplicationDocumentPolicy, 'remove')
  remove(@Param('applicationId') applicationId: string, @Param('documentId') id: string) {
    return this.applicationDocumentsService.remove(applicationId, id);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @ApiRuleViolations(ruleCode.ApplicationDecided)
  @Post(':documentId/restore')
  @HttpCode(200)
  @Can(ApplicationDocumentPolicy, 'restore')
  restore(@Param('applicationId') applicationId: string, @Param('documentId') id: string) {
    return this.applicationDocumentsService.restore(applicationId, id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':documentId/force')
  @Can(ApplicationDocumentPolicy, 'forceDelete')
  forceDelete(@Param('applicationId') applicationId: string, @Param('documentId') id: string) {
    return this.applicationDocumentsService.forceDelete(applicationId, id);
  }
}
