import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApiValidationError, paginated } from '../../openapi/responses.js';
import { ClassAnnouncementPolicy } from './class-announcement.policy.js';
import { classAnnouncementsList } from './class-announcements.list.js';
import { ClassAnnouncementsService } from './class-announcements.service.js';
import {
  type CreateClassAnnouncementDto,
  createClassAnnouncementSchema,
} from './dto/create-class-announcement.dto.js';
import {
  type UpdateClassAnnouncementDto,
  updateClassAnnouncementSchema,
} from './dto/update-class-announcement.dto.js';
import { classAnnouncement } from './entities/class-announcement.entity.js';

/** The section's teacher manages them. Its enrolled students read the published ones. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('sections/:sectionId/announcements')
export class ClassAnnouncementsController {
  constructor(private readonly classAnnouncementsService: ClassAnnouncementsService) {}

  @ApiCreatedResponse({ standardSchema: classAnnouncement })
  @ApiValidationError()
  @Post()
  @Can(ClassAnnouncementPolicy, 'create')
  create(
    @Param('sectionId') sectionId: string,
    @Body({ schema: createClassAnnouncementSchema })
    createClassAnnouncementDto: CreateClassAnnouncementDto,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.create(sectionId, createClassAnnouncementDto, caller);
  }

  @ApiOkResponse({ standardSchema: paginated(classAnnouncement) })
  @ApiValidationError()
  @Get()
  @Can(ClassAnnouncementPolicy, 'view')
  findAll(
    @Param('sectionId') sectionId: string,
    @Query({ schema: classAnnouncementsList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.findAll(sectionId, query, caller);
  }

  @ApiOkResponse({ standardSchema: classAnnouncement })
  @Get(':announcementId')
  @Can(ClassAnnouncementPolicy, 'view')
  findOne(
    @Param('sectionId') sectionId: string,
    @Param('announcementId') announcementId: string,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.findOne(sectionId, announcementId, caller);
  }

  /** A null `publishedAt` turns the post back into a draft. */
  @ApiOkResponse({ standardSchema: classAnnouncement })
  @ApiValidationError()
  @Patch(':announcementId')
  @Can(ClassAnnouncementPolicy, 'update')
  update(
    @Param('sectionId') sectionId: string,
    @Param('announcementId') announcementId: string,
    @Body({ schema: updateClassAnnouncementSchema })
    updateClassAnnouncementDto: UpdateClassAnnouncementDto,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.update(
      sectionId,
      announcementId,
      updateClassAnnouncementDto,
      caller,
    );
  }

  @ApiOkResponse()
  @Delete(':announcementId')
  @Can(ClassAnnouncementPolicy, 'delete')
  remove(
    @Param('sectionId') sectionId: string,
    @Param('announcementId') announcementId: string,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.remove(sectionId, announcementId, caller);
  }

  @ApiOkResponse({ standardSchema: classAnnouncement })
  @Post(':announcementId/restore')
  @HttpCode(200)
  @Can(ClassAnnouncementPolicy, 'restore')
  restore(
    @Param('sectionId') sectionId: string,
    @Param('announcementId') announcementId: string,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.restore(sectionId, announcementId, caller);
  }
}
