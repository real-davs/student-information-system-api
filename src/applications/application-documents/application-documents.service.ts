import type { StoredUpload } from '@nestjs/storage';
import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { DownloadLink } from '../../files/download-link.js';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateApplicationDocumentDto } from './dto/create-application-document.dto.js';
import type { UpdateApplicationDocumentDto } from './dto/update-application-document.dto.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { can } from '../../lib/permissions.js';
import { listScope } from '../../lib/record-access.js';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { applicationDocumentsList } from './application-documents.list.js';
import { ApplicationDocumentsRepository } from './application-documents.repository.js';

@Injectable()
export class ApplicationDocumentsService {
  constructor(
    private readonly applicationDocumentsRepository: ApplicationDocumentsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
    private readonly files: StoredFiles,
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
        status: 'pending',
        uploadedAt: new Date().toISOString(),
      });
    } catch (error) {
      await this.files.remove(file.key);
      throw error;
    }
  }

  findAll(query: ListQuery): Promise<Page<ApplicationDocument>> {
    const user = this.user();

    return this.applicationDocumentsRepository.findAll(
      applicationDocumentsList.window(query, user),
      listScope(user, 'applicationDocuments'),
    );
  }

  async findOne(id: string): Promise<ApplicationDocument> {
    return (await this.findVisible(id)).record;
  }

  /** A short-lived link to the file, for whoever may see the document. */
  async download(id: string): Promise<DownloadLink> {
    const { record, key } = await this.findVisible(id);

    return this.files.downloadLink(key, record.originalName);
  }

  async update(
    id: string,
    updateApplicationDocumentDto: UpdateApplicationDocumentDto,
  ): Promise<ApplicationDocument> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicationDocumentPolicy, 'update', user, access);

    const document = await this.applicationDocumentsRepository.update(
      { id, ...updateApplicationDocumentDto },
      { requireOpen: !can(user, 'applicationDocuments.update') },
    );

    if (document === null) throw new NotFoundException();

    return document;
  }

  async remove(id: string): Promise<void> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicationDocumentPolicy, 'delete', user, access);

    const key = await this.applicationDocumentsRepository.delete(id, {
      requireOpen: !can(user, 'applicationDocuments.delete'),
    });

    if (key === null) throw new NotFoundException();
    // The row is gone for good, so its file goes too, now that the delete committed.
    await this.files.remove(key);
  }

  private user() {
    return this.context.requireUser();
  }

  private async authorizeAttach(applicationId: string) {
    const user = this.user();
    const access = await this.applicationDocumentsRepository.findApplicationAccess(applicationId);

    if (
      !access ||
      !(await this.authorization.can(ApplicationDocumentPolicy, 'view', user, access))
    ) {
      throw new NotFoundException('Application not found');
    }
    await this.authorization.authorize(ApplicationDocumentPolicy, 'attach', user, access);
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string) {
    const found = await this.applicationDocumentsRepository.findById(id);

    if (
      !found ||
      !(await this.authorization.can(ApplicationDocumentPolicy, 'view', this.user(), found.access))
    ) {
      throw new NotFoundException();
    }

    return found;
  }
}
