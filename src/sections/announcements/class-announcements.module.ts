import { Module } from '@nestjs/common';
import { AnnouncementFeedController } from './announcement-feed.controller.js';
import { ClassAnnouncementPolicy } from './class-announcement.policy.js';
import { ClassAnnouncementsController } from './class-announcements.controller.js';
import { ClassAnnouncementsRepository } from './class-announcements.repository.js';
import { ClassAnnouncementsService } from './class-announcements.service.js';

@Module({
  controllers: [ClassAnnouncementsController, AnnouncementFeedController],
  providers: [ClassAnnouncementPolicy, ClassAnnouncementsService, ClassAnnouncementsRepository],
})
export class ClassAnnouncementsModule {}
