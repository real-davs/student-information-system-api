import type { StoredUpload } from '@nestjs/storage';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { DownloadLink } from '../../files/download-link.js';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateRequirementReviewDto } from './dto/create-requirement-review.dto.js';
import type { RequirementReview } from './entities/requirement-review.entity.js';
import type { RequirementUpload } from './entities/requirement-upload.entity.js';
import type { StudentRequirement } from './entities/student-requirement.entity.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { found } from '../../lib/utils.js';
import { studentRequirementsList } from './student-requirements.list.js';
import { StudentRequirementsRepository } from './student-requirements.repository.js';

const STUDENT_NOT_FOUND = 'Student not found';
const NOT_FOUND = 'Student requirement not found';

/** Who may do what is the route's check (`StudentRequirementPolicy`). */
@Injectable()
export class StudentRequirementsService {
  constructor(
    private readonly studentRequirementsRepository: StudentRequirementsRepository,
    private readonly files: StoredFiles,
  ) {}

  async findAll(
    studentId: string,
    query: ListQuery,
    caller: User,
  ): Promise<Page<StudentRequirement>> {
    if (!(await this.studentRequirementsRepository.studentExists(studentId))) {
      throw new NotFoundException(STUDENT_NOT_FOUND);
    }

    return this.studentRequirementsRepository.findAll(
      studentId,
      studentRequirementsList.window(query, caller),
    );
  }

  async sync(studentId: string): Promise<StudentRequirement[]> {
    return found(await this.studentRequirementsRepository.sync(studentId), STUDENT_NOT_FOUND);
  }

  async upload(
    studentId: string,
    studentRequirementId: string,
    file: StoredUpload,
    caller: User,
  ): Promise<RequirementUpload> {
    // The file is stored before this runs, and nothing else removes it when
    // the request is refused.
    try {
      return found(
        await this.studentRequirementsRepository.createUpload({
          studentId,
          studentRequirementId,
          originalName: file.originalname,
          path: file.key,
          mimeType: file.contentType,
          sizeBytes: file.size,
          uploadedBy: caller.id,
        }),
        NOT_FOUND,
      );
    } catch (error) {
      await this.files.remove(file.key);
      throw error;
    }
  }

  /** A short-lived link to the file. */
  async download(
    studentId: string,
    studentRequirementId: string,
    uploadId: string,
  ): Promise<DownloadLink> {
    const { key, originalName } = found(
      await this.studentRequirementsRepository.findUploadFile(
        { studentId, studentRequirementId },
        uploadId,
      ),
      'Upload not found',
    );

    return this.files.downloadLink(key, originalName);
  }

  async review(
    studentId: string,
    studentRequirementId: string,
    { decision, remarks }: CreateRequirementReviewDto,
    caller: User,
  ): Promise<RequirementReview> {
    return found(
      await this.studentRequirementsRepository.createReview({
        studentId,
        studentRequirementId,
        decision,
        remarks: remarks ?? null,
        reviewedBy: caller.id,
      }),
      NOT_FOUND,
    );
  }
}
