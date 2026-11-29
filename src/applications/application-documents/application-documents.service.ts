import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { AuthenticationContext } from "@nestjs/authentication";
import { AuthorizationService } from "@nestjs/authorization";
import { Storage, type StoredUpload } from "@nestjs/storage";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";
import { ApplicationDocumentPolicy } from "./application-document.policy.js";
import type { CreateApplicationDocumentDto } from "./dto/create-application-document.dto.js";
import type { ApplicationDocument } from "./entities/application-document.entity.js";
import type { UpdateApplicationDocumentDto } from "./dto/update-application-document.dto.js";
import { isAdmin, listScope } from "../../lib/record-access.js";
import type { User } from "../../users/users.schema.js";
import type { ListQuery, Page } from "../../lib/list-query.js";
import { applicationDocumentsList } from "./application-documents.list.js";

@Injectable()
export class ApplicationDocumentsService {
  private readonly logger = new Logger(ApplicationDocumentsService.name);

  constructor(
    private readonly applicationDocumentsRepository: ApplicationDocumentsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
    private readonly storage: Storage,
  ) {}

  async create(
    createApplicationDocumentDto: CreateApplicationDocumentDto,
    file: StoredUpload,
  ): Promise<ApplicationDocument> {
    // The upload is stored before this runs, and nothing else removes it when
    // the service refuses the request.
    try {
      await this.authorizeAttach(createApplicationDocumentDto.applicationId);

      return await this.applicationDocumentsRepository.create({
        ...createApplicationDocumentDto,
        originalName: file.originalname,
        path: file.key,
        mimeType: file.contentType,
        sizeBytes: file.size,
        status: "pending",
        uploadedAt: new Date().toISOString(),
      });
    } catch (error) {
      await this.discard(file.key);
      throw error;
    }
  }

  findAll(query: ListQuery): Promise<Page<ApplicationDocument>> {
    const user = this.user();

    return this.applicationDocumentsRepository.findAll(
      applicationDocumentsList.window(query, user),
      listScope(user),
    );
  }

  async findOne(id: string): Promise<ApplicationDocument> {
    return (await this.findVisible(id)).record;
  }

  async update(
    id: string,
    updateApplicationDocumentDto: UpdateApplicationDocumentDto,
  ): Promise<ApplicationDocument> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationDocumentPolicy,
      "update",
      user,
      access,
    );

    const document = await this.applicationDocumentsRepository.update(
      { id, ...updateApplicationDocumentDto },
      { requireOpen: !isAdmin(user) },
    );

    if (document === null) throw new NotFoundException();

    return document;
  }

  async remove(id: string): Promise<void> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationDocumentPolicy,
      "delete",
      user,
      access,
    );

    const deleted = await this.applicationDocumentsRepository.delete(id, {
      requireOpen: !isAdmin(user),
    });

    if (!deleted) throw new NotFoundException();
  }

  private user() {
    return this.context.requireUser();
  }

  private async authorizeAttach(applicationId: string) {
    const user = this.user();
    const access =
      await this.applicationDocumentsRepository.findApplicationAccess(
        applicationId,
      );

    if (
      !access ||
      !(await this.authorization.can(
        ApplicationDocumentPolicy,
        "view",
        user,
        access,
      ))
    ) {
      throw new NotFoundException("Application not found");
    }
    await this.authorization.authorize(
      ApplicationDocumentPolicy,
      "attach",
      user,
      access,
    );
  }

  private async discard(key: string) {
    try {
      await this.storage.disk("private").delete(key);
    } catch (error) {
      // The request's own error matters more than this one.
      this.logger.error(
        `Could not delete the rejected upload ${key}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string) {
    const found = await this.applicationDocumentsRepository.findById(id);

    if (
      !found ||
      !(await this.authorization.can(
        ApplicationDocumentPolicy,
        "view",
        this.user(),
        found.access,
      ))
    ) {
      throw new NotFoundException();
    }

    return found;
  }
}
