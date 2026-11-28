import { Authenticate } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { ApplicantRecordsPolicy } from "../../auth/applicant-records.policy.js";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { type StoredUpload, uploadToDisk } from "@nestjs/storage";
import { ApplicationDocumentsService } from "./application-documents.service.js";
import {
  type CreateApplicationDocumentDto,
  createApplicationDocumentSchema,
} from "./dto/create-application-document.dto.js";
import {
  type UpdateApplicationDocumentDto,
  updateApplicationDocumentSchema,
} from "./dto/update-application-document.dto.js";
import { applicationDocument } from "./entities/application-document.entity.js";
import z from "zod";

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Can(ApplicantRecordsPolicy, "manage")
@Controller("application/documents")
export class ApplicationDocumentsController {
  constructor(
    private readonly applicationDocumentsService: ApplicationDocumentsService,
  ) {}

  @ApiCreatedResponse({ standardSchema: applicationDocument })
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      storage: uploadToDisk({
        disk: "private",
        contentTypes: [
          "application/pdf",
          "image/jpeg",
          "image/png",
          "image/webp",
        ],
      }),
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  create(
    @Body({ schema: createApplicationDocumentSchema })
    createApplicationDocumentDto: CreateApplicationDocumentDto,
    @UploadedFile() file: StoredUpload | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Attach the document as the "file" field');
    }
    return this.applicationDocumentsService.create(
      createApplicationDocumentDto,
      file,
    );
  }

  @ApiOkResponse({ standardSchema: z.array(applicationDocument) })
  @Get()
  findAll() {
    return this.applicationDocumentsService.findAll();
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.applicationDocumentsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: applicationDocument })
  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicationDocumentSchema })
    updateApplicationDocumentDto: UpdateApplicationDocumentDto,
  ) {
    return this.applicationDocumentsService.update(
      id,
      updateApplicationDocumentDto,
    );
  }

  @ApiOkResponse()
  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.applicationDocumentsService.remove(id);
  }
}
