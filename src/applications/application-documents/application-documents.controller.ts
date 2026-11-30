import type { StoredUpload } from '@nestjs/storage';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import { downloadLink } from '../../files/download-link.js';
import { acceptUpload, fileFolder, fileKind } from '../../files/file-kinds.js';
import { ApiValidationError, paginated } from '../../openapi/responses.js';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { applicationDocumentsList } from './application-documents.list.js';
import { ApplicationDocumentsService } from './application-documents.service.js';
import {
  type CreateApplicationDocumentDto,
  createApplicationDocumentSchema,
} from './dto/create-application-document.dto.js';
import {
  type UpdateApplicationDocumentDto,
  updateApplicationDocumentSchema,
} from './dto/update-application-document.dto.js';
import { applicationDocument } from './entities/application-document.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('application/documents')
export class ApplicationDocumentsController {
  constructor(private readonly applicationDocumentsService: ApplicationDocumentsService) {}

  @ApiCreatedResponse({ standardSchema: applicationDocument })
  @Post()
  @Can(ApplicationDocumentPolicy, 'create')
  @UseInterceptors(acceptUpload(fileKind.document, fileFolder.applicationDocuments))
  create(
    @Body({ schema: createApplicationDocumentSchema })
    createApplicationDocumentDto: CreateApplicationDocumentDto,
    @UploadedFile() file: StoredUpload | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Attach the document as the "file" field');
    }
    return this.applicationDocumentsService.create(createApplicationDocumentDto, file);
  }

  @ApiOkResponse({ standardSchema: paginated(applicationDocument) })
  @ApiValidationError()
  @Get()
  @Can(ApplicationDocumentPolicy, 'read')
  findAll(@Query({ schema: applicationDocumentsList.schema }) query: ListQuery) {
    return this.applicationDocumentsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @Get(':id')
  @Can(ApplicationDocumentPolicy, 'read')
  findOne(@Param('id') id: string) {
    return this.applicationDocumentsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: downloadLink })
  @Get(':id/download')
  @Can(ApplicationDocumentPolicy, 'read')
  download(@Param('id') id: string) {
    return this.applicationDocumentsService.download(id);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @Patch(':id')
  @Can(ApplicationDocumentPolicy, 'change')
  update(
    @Param('id') id: string,
    @Body({ schema: updateApplicationDocumentSchema })
    updateApplicationDocumentDto: UpdateApplicationDocumentDto,
  ) {
    return this.applicationDocumentsService.update(id, updateApplicationDocumentDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(ApplicationDocumentPolicy, 'change')
  remove(@Param('id') id: string) {
    return this.applicationDocumentsService.remove(id);
  }
}
