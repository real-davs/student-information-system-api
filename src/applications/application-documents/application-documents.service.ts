import { Injectable, NotFoundException } from "@nestjs/common";
import type { StoredUpload } from "@nestjs/storage";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";
import { CreateApplicationDocumentDto } from "./dto/create-application-document.dto.js";
import { ApplicationDocument } from "./entities/application-document.entity.js";
import { UpdateApplicationDocumentDto } from "./dto/update-application-document.dto.js";

@Injectable()
export class ApplicationDocumentsService {
  constructor(
    private readonly applicationDocumentsRepository: ApplicationDocumentsRepository,
  ) {}

  create(
    createApplicationDocumentDto: CreateApplicationDocumentDto,
    file: StoredUpload,
  ): Promise<ApplicationDocument> {
    return this.applicationDocumentsRepository.create({
      ...createApplicationDocumentDto,
      originalName: file.originalname,
      path: file.key,
      mimeType: file.contentType,
      sizeBytes: file.size,
      status: "pending",
      uploadedAt: new Date().toISOString(),
    });
  }

  findAll(): Promise<ApplicationDocument[]> {
    return this.applicationDocumentsRepository.findAll();
  }

  async findOne(id: string): Promise<ApplicationDocument> {
    const document = await this.applicationDocumentsRepository.findById(id);

    if (document === null) throw new NotFoundException();

    return document;
  }

  async update(
    id: string,
    updateApplicationDocumentDto: UpdateApplicationDocumentDto,
  ): Promise<ApplicationDocument> {
    const document = await this.applicationDocumentsRepository.update({
      id,
      ...updateApplicationDocumentDto,
    });

    if (document === null) throw new NotFoundException();

    return document;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.applicationDocumentsRepository.delete(id);

    if (!deleted) throw new NotFoundException();
  }
}
