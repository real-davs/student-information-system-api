import type { StoredUpload } from '@nestjs/storage';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import z from 'zod';
import type { ListQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import { downloadLink } from '../../files/download-link.js';
import { acceptUpload, fileFolder, fileKind } from '../../files/file-kinds.js';
import { ApiUpload, ApiValidationError, paginated } from '../../openapi/responses.js';
import {
  type CreateRequirementReviewDto,
  createRequirementReviewSchema,
} from './dto/create-requirement-review.dto.js';
import { requirementReview } from './entities/requirement-review.entity.js';
import { requirementUpload } from './entities/requirement-upload.entity.js';
import { studentRequirement } from './entities/student-requirement.entity.js';
import { StudentRequirementPolicy } from './student-requirement.policy.js';
import { studentRequirementsList } from './student-requirements.list.js';
import { StudentRequirementsService } from './student-requirements.service.js';

/**
 * A student's requirements. Another student's row or upload is a 404. Uploads and
 * reviews are append-only: no update or delete routes.
 */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('students/:studentId/requirements')
export class StudentRequirementsController {
  constructor(private readonly studentRequirementsService: StudentRequirementsService) {}

  @ApiOkResponse({ standardSchema: paginated(studentRequirement) })
  @ApiValidationError()
  @Get()
  @Can(StudentRequirementPolicy, 'read')
  findAll(
    @Param('studentId') studentId: string,
    @Query({ schema: studentRequirementsList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.studentRequirementsService.findAll(studentId, query, caller);
  }

  /** Adds the active required items the student doesn't have yet, and returns only those. */
  @ApiOkResponse({ standardSchema: z.array(studentRequirement) })
  @Post('sync')
  @HttpCode(200)
  @Can(StudentRequirementPolicy, 'sync')
  sync(@Param('studentId') studentId: string) {
    return this.studentRequirementsService.sync(studentId);
  }

  @ApiCreatedResponse({ standardSchema: requirementUpload })
  @ApiUpload(fileKind.document)
  @Post(':studentRequirementId/uploads')
  @Can(StudentRequirementPolicy, 'upload')
  @UseInterceptors(acceptUpload(fileKind.document, fileFolder.requirementUploads))
  upload(
    @Param('studentId') studentId: string,
    @Param('studentRequirementId') studentRequirementId: string,
    @UploadedFile() file: StoredUpload | undefined,
    @CurrentUser() caller: User,
  ) {
    if (!file) {
      throw new BadRequestException('Attach the document as the "file" field');
    }
    return this.studentRequirementsService.upload(studentId, studentRequirementId, file, caller);
  }

  @ApiOkResponse({ standardSchema: downloadLink })
  @Get(':studentRequirementId/uploads/:uploadId/download')
  @Can(StudentRequirementPolicy, 'read')
  download(
    @Param('studentId') studentId: string,
    @Param('studentRequirementId') studentRequirementId: string,
    @Param('uploadId') uploadId: string,
  ) {
    return this.studentRequirementsService.download(studentId, studentRequirementId, uploadId);
  }

  @ApiCreatedResponse({ standardSchema: requirementReview })
  @ApiValidationError()
  @Post(':studentRequirementId/reviews')
  @Can(StudentRequirementPolicy, 'review')
  review(
    @Param('studentId') studentId: string,
    @Param('studentRequirementId') studentRequirementId: string,
    @Body({ schema: createRequirementReviewSchema })
    createRequirementReviewDto: CreateRequirementReviewDto,
    @CurrentUser() caller: User,
  ) {
    return this.studentRequirementsService.review(
      studentId,
      studentRequirementId,
      createRequirementReviewDto,
      caller,
    );
  }
}
