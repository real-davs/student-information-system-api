import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApiValidationError, paginated } from '../../openapi/responses.js';
import { ClassAnnouncementPolicy } from './class-announcement.policy.js';
import { announcementFeedList } from './class-announcements.list.js';
import { ClassAnnouncementsService } from './class-announcements.service.js';
import { feedAnnouncement } from './entities/feed-announcement.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('students/me/announcements')
export class AnnouncementFeedController {
  constructor(private readonly classAnnouncementsService: ClassAnnouncementsService) {}

  /** The published posts of every section the student is enrolled in. */
  @ApiOkResponse({ standardSchema: paginated(feedAnnouncement) })
  @ApiValidationError()
  @Get()
  @Can(ClassAnnouncementPolicy, 'viewFeed')
  findAll(
    @Query({ schema: announcementFeedList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.classAnnouncementsService.feed(query, caller);
  }
}
