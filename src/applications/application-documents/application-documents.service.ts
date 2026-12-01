import type { StoredUpload } from '@nestjs/storage';
import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { DownloadLink } from '../../files/download-link.js';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateApplicationDocumentDto } from './dto/create-application-document.dto.js';
import type { VerifyApplicationDocumentDto } from './dto/verify-application-document.dto.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { can } from '../../lib/permissions.js';
import { found } from '../../lib/utils.js';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { applicationDocumentsList } from './application-documents.list.js';
import {
  ApplicationDocumentsRepository,
  type FoundApplicationDocument,
} from './application-documents.repository.js';

const NOT_FOUND = 'Document not found';
const APPLICATION_NOT_FOUND = 'Application not found';

@Injectable()
export class ApplicationDocumentsService {
  constructor(
    private readonly applicationDocumentsRepository: ApplicationDocumentsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
    private readonly files: StoredFiles,
  ) {}

  async create(
    applicationId: string,
    { type }: CreateApplicationDocumentDto,
    file: StoredUpload,
  ): Promise<ApplicationDocument> {
    // The upload is stored before this runs, and nothing else removes it when
    // the service refuses the request.
    try {
      const user = this.user();
      await this.authorizeAttach(applicationId);

      return await this.applicationDocumentsRepository.create(
        {
          applicationId,
          type,
          originalName: file.originalname,
          path: file.key,
          mimeType: file.contentType,
          sizeBytes: file.size,
          uploadedBy: user.id,
        },
        { replacementOnly: !can(user, 'applicationDocuments.create') },
      );
    } catch (error) {
      await this.files.remove(file.key);
      throw error;
    }
  }

  async findAll(applicationId: string, query: ListQuery): Promise<Page<ApplicationDocument>> {
    const user = this.user();
    await this.findVisibleApplication(applicationId);

    return this.applicationDocumentsRepository.findAll(
      applicationId,
      applicationDocumentsList.window(query, user),
    );
  }

  async findOne(applicationId: string, id: string): Promise<ApplicationDocument> {
    return (await this.findVisible(applicationId, id)).record;
  }

  /** A short-lived link to the file, for whoever may see the document. */
  async download(applicationId: string, id: string): Promise<DownloadLink> {
    const { record, key } = await this.findVisible(applicationId, id);

    return this.files.downloadLink(key, record.originalName);
  }

  async verify(
    applicationId: string,
    id: string,
    { status, remarks }: VerifyApplicationDocumentDto,
  ): Promise<ApplicationDocument> {
    const user = this.user();
    const { access } = await this.findVisible(applicationId, id);
    await this.authorization.authorize(ApplicationDocumentPolicy, 'verify', user, access);

    return found(
      await this.applicationDocumentsRepository.verify(applicationId, id, {
        status,
        remarks: remarks ?? null,
        verifiedBy: user.id,
      }),
      NOT_FOUND,
    );
  }

  /** A soft delete: the file stays until a force delete. */
  async remove(applicationId: string, id: string): Promise<void> {
    const user = this.user();
    const { access } = await this.findVisible(applicationId, id);
    await this.authorization.authorize(ApplicationDocumentPolicy, 'delete', user, access);

    const deleted = await this.applicationDocumentsRepository.delete(applicationId, id, {
      requireOpen: !can(user, 'applicationDocuments.delete'),
    });

    if (!deleted) throw new NotFoundException(NOT_FOUND);
  }

  async restore(applicationId: string, id: string): Promise<ApplicationDocument> {
    return found(await this.applicationDocumentsRepository.restore(applicationId, id), NOT_FOUND);
  }

  async forceDelete(applicationId: string, id: string): Promise<void> {
    const key = found(
      await this.applicationDocumentsRepository.forceDelete(applicationId, id),
      NOT_FOUND,
    );
    // The row is gone for good, so its file goes too, now that the delete committed.
    await this.files.remove(key);
  }

  private user() {
    return this.context.requireUser();
  }

  /** Someone else's application is a 404, so it doesn't reveal that it exists. */
  private async findVisibleApplication(applicationId: string) {
    const access = await this.applicationDocumentsRepository.findApplicationAccess(applicationId);

    if (
      !access ||
      !(await this.authorization.can(ApplicationDocumentPolicy, 'view', this.user(), access))
    ) {
      throw new NotFoundException(APPLICATION_NOT_FOUND);
    }

    return access;
  }

  private async authorizeAttach(applicationId: string) {
    const access = await this.findVisibleApplication(applicationId);
    await this.authorization.authorize(ApplicationDocumentPolicy, 'attach', this.user(), access);
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(applicationId: string, id: string): Promise<FoundApplicationDocument> {
    const document = await this.applicationDocumentsRepository.findById(applicationId, id);

    if (
      !document ||
      !(await this.authorization.can(
        ApplicationDocumentPolicy,
        'view',
        this.user(),
        document.access,
      ))
    ) {
      throw new NotFoundException(NOT_FOUND);
    }

    return document;
  }
}
