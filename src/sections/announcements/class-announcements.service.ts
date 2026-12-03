import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateClassAnnouncementDto } from './dto/create-class-announcement.dto.js';
import type { UpdateClassAnnouncementDto } from './dto/update-class-announcement.dto.js';
import type { ClassAnnouncement } from './entities/class-announcement.entity.js';
import type { FeedAnnouncement } from './entities/feed-announcement.entity.js';
import { found } from '../../lib/utils.js';
import { ClassAnnouncementPolicy } from './class-announcement.policy.js';
import { announcementFeedList, classAnnouncementsList } from './class-announcements.list.js';
import { ClassAnnouncementsRepository } from './class-announcements.repository.js';

const NOT_FOUND = 'Announcement not found';
const SECTION_NOT_FOUND = 'Section not found';

const toDate = (value: string | null) => (value === null ? null : new Date(value));

/** `now` is when the request arrived: a past publish time becomes it. */
@Injectable()
export class ClassAnnouncementsService {
  constructor(
    private readonly classAnnouncementsRepository: ClassAnnouncementsRepository,
    private readonly authorization: AuthorizationService,
  ) {}

  async create(
    sectionId: string,
    { title, body, publishedAt }: CreateClassAnnouncementDto,
    caller: User,
  ): Promise<ClassAnnouncement> {
    const now = new Date();
    await this.authorize('manageSection', sectionId, caller);
    return found(
      await this.classAnnouncementsRepository.create(
        { sectionId, userId: caller.id, now },
        { title, body, publishedAt: toDate(publishedAt ?? null) },
      ),
      SECTION_NOT_FOUND,
    );
  }

  async findAll(
    sectionId: string,
    query: ListQuery,
    caller: User,
  ): Promise<Page<ClassAnnouncement>> {
    const now = new Date();
    const access = await this.authorize('viewSection', sectionId, caller);
    return this.classAnnouncementsRepository.findBySection(
      sectionId,
      classAnnouncementsList.window(query, caller),
      access,
      now,
    );
  }

  async findOne(sectionId: string, id: string, caller: User): Promise<ClassAnnouncement> {
    const now = new Date();
    const access = await this.authorize('viewSection', sectionId, caller);
    return found(
      await this.classAnnouncementsRepository.findOne(sectionId, id, access, now),
      NOT_FOUND,
    );
  }

  /** The caller's own sections: the query itself keeps to them. */
  feed(query: ListQuery, caller: User): Promise<Page<FeedAnnouncement>> {
    return this.classAnnouncementsRepository.findFeed(
      caller.id,
      announcementFeedList.window(query, caller),
      new Date(),
    );
  }

  async update(
    sectionId: string,
    id: string,
    { title, body, publishedAt }: UpdateClassAnnouncementDto,
    caller: User,
  ): Promise<ClassAnnouncement> {
    const now = new Date();
    await this.authorize('manageSection', sectionId, caller);
    return found(
      await this.classAnnouncementsRepository.update(
        { sectionId, id, userId: caller.id, now },
        {
          title,
          body,
          publishedAt: publishedAt === undefined ? undefined : toDate(publishedAt),
        },
      ),
      NOT_FOUND,
    );
  }

  async remove(sectionId: string, id: string, caller: User): Promise<void> {
    await this.authorize('manageSection', sectionId, caller);
    if (!(await this.classAnnouncementsRepository.delete({ sectionId, id, userId: caller.id }))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async restore(sectionId: string, id: string, caller: User): Promise<ClassAnnouncement> {
    const now = new Date();
    await this.authorize('manageSection', sectionId, caller);
    return found(
      await this.classAnnouncementsRepository.restore({ sectionId, id, userId: caller.id, now }),
      NOT_FOUND,
    );
  }

  private async authorize(
    ability: 'viewSection' | 'manageSection',
    sectionId: string,
    caller: User,
  ) {
    const access = found(
      await this.classAnnouncementsRepository.findAccess(sectionId, caller.id),
      SECTION_NOT_FOUND,
    );
    await this.authorization.authorize(ClassAnnouncementPolicy, ability, caller, access);
    return access;
  }
}
