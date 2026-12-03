import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns, lte, type SQL } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { SectionAnnouncementsAccess } from './class-announcement.policy.js';
import type { ClassAnnouncement } from './entities/class-announcement.entity.js';
import type { FeedAnnouncement } from './entities/feed-announcement.entity.js';
import { type AuditEntry, AuditService } from '../../audit-log/audit.service.js';
import { subjects } from '../../database/schemas/catalog/subject.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { classAnnouncements } from '../../database/schemas/sections/class-announcement.js';
import { sections } from '../../database/schemas/sections/section.js';
import { students } from '../../database/schemas/students/student.js';
import { hasEnrolledStudent } from '../../enrollments/has-enrolled-student.js';
import {
  type CatalogRecords,
  deleteRecord,
  findLive,
  restoreRecord,
} from '../../lib/catalog-lifecycle.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { enrollmentStatus } from '../../lib/enums/enrollment-status.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { defined, hasChanges, type Patch } from '../../lib/utils.js';
import { isTaughtBy } from '../is-taught-by.js';
import {
  type ClassAnnouncementRow,
  toClassAnnouncement,
  toFeedAnnouncement,
} from './class-announcement.mapper.js';

type Content = Pick<ClassAnnouncementRow, 'title' | 'body' | 'publishedAt'>;

/** Which post, who writes, and when the request arrived. */
export type AnnouncementTarget = {
  sectionId: string;
  id: string;
  userId: string;
  now: Date;
};

/** What a student may read. The caller checks or joins the enrollment. */
const isReadable = (now: Date): SQL | undefined =>
  and(lte(classAnnouncements.publishedAt, now), notDeleted(classAnnouncements));

/** A post can't be backdated. */
const notBefore = (publishedAt: Date | null, now: Date): Date | null =>
  publishedAt !== null && publishedAt < now ? now : publishedAt;

/**
 * Every write locks the section first and checks its teacher again, then locks the
 * post. `null` when the section is missing or deleted, or the post isn't in it.
 */
@Injectable()
export class ClassAnnouncementsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  async findAccess(sectionId: string, userId: string): Promise<SectionAnnouncementsAccess | null> {
    const [section] = await this.database
      .select()
      .from(sections)
      .where(and(eq(sections.id, sectionId), notDeleted(sections)));
    if (!section) return null;

    const [taught, enrolled] = await Promise.all([
      isTaughtBy(this.database, section, userId),
      hasEnrolledStudent(this.database, section, userId),
    ]);
    return { taught, enrolled };
  }

  /** Every post for the teacher; only the published ones otherwise. */
  async findBySection(
    sectionId: string,
    window: ListWindow,
    { taught }: Pick<SectionAnnouncementsAccess, 'taught'>,
    now: Date,
  ): Promise<Page<ClassAnnouncement>> {
    const where = and(
      eq(classAnnouncements.sectionId, sectionId),
      taught ? undefined : isReadable(now),
      window.where,
    );
    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(classAnnouncements)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(classAnnouncements).where(where),
    ]);
    return toPage(
      rows.map((row) => toClassAnnouncement(row, now)),
      defined(totals[0]).total,
      window,
    );
  }

  /** The teacher reads deleted posts too. */
  async findOne(
    sectionId: string,
    id: string,
    { taught }: Pick<SectionAnnouncementsAccess, 'taught'>,
    now: Date,
  ): Promise<ClassAnnouncement | null> {
    const [row] = await this.database
      .select()
      .from(classAnnouncements)
      .where(
        and(
          eq(classAnnouncements.id, id),
          eq(classAnnouncements.sectionId, sectionId),
          taught ? undefined : isReadable(now),
        ),
      );
    return row ? toClassAnnouncement(row, now) : null;
  }

  /** Published posts of the live sections the user is enrolled in. */
  async findFeed(userId: string, window: ListWindow, now: Date): Promise<Page<FeedAnnouncement>> {
    const where = and(
      eq(students.userId, userId),
      eq(enrollments.status, enrollmentStatus.Enrolled),
      notDeleted(sections),
      isReadable(now),
      window.where,
    );
    // One enrollment per student and section, so no post comes twice.
    const [rows, totals] = await Promise.all([
      this.database
        .select({
          announcement: getColumns(classAnnouncements),
          section: { id: sections.id, code: sections.code },
          subject: { id: subjects.id, code: subjects.code, title: subjects.title },
        })
        .from(classAnnouncements)
        .innerJoin(sections, eq(classAnnouncements.sectionId, sections.id))
        .innerJoin(subjects, eq(sections.subjectId, subjects.id))
        .innerJoin(enrollments, eq(enrollments.sectionId, sections.id))
        .innerJoin(students, eq(enrollments.studentId, students.id))
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database
        .select({ total: count() })
        .from(classAnnouncements)
        .innerJoin(sections, eq(classAnnouncements.sectionId, sections.id))
        .innerJoin(enrollments, eq(enrollments.sectionId, sections.id))
        .innerJoin(students, eq(enrollments.studentId, students.id))
        .where(where),
    ]);
    return toPage(
      rows.map(({ announcement, section, subject }) =>
        toFeedAnnouncement(announcement, { ...section, subject }, now),
      ),
      defined(totals[0]).total,
      window,
    );
  }

  create(
    { sectionId, userId, now }: Omit<AnnouncementTarget, 'id'>,
    { title, body, publishedAt }: Content,
  ): Promise<ClassAnnouncement | null> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockTaughtSection(tx, sectionId, userId))) return null;

      const row = defined(
        (
          await tx
            .insert(classAnnouncements)
            .values({
              sectionId,
              title,
              body,
              postedBy: userId,
              publishedAt: notBefore(publishedAt, now),
            })
            .returning()
        )[0],
      );
      await this.record(tx, sectionId, row.id, {
        event: auditEvent.Created,
        description: 'Created class announcement',
        attributes: row,
      });
      return toClassAnnouncement(row, now);
    });
  }

  /** Sending the publish time it already has keeps it, even when it's past. */
  update(
    { sectionId, id, userId, now }: AnnouncementTarget,
    { title, body, publishedAt }: Patch<Content>,
  ): Promise<ClassAnnouncement | null> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockTaughtSection(tx, sectionId, userId))) return null;
      const current = await findLive(tx, classAnnouncements, id);
      if (!current || current.sectionId !== sectionId) return null;

      const changes = {
        title,
        body,
        publishedAt:
          publishedAt === undefined || publishedAt?.getTime() === current.publishedAt?.getTime()
            ? undefined
            : notBefore(publishedAt, now),
      };
      if (!hasChanges(changes)) return toClassAnnouncement(current, now);

      const row = defined(
        (
          await tx
            .update(classAnnouncements)
            .set(changes)
            .where(eq(classAnnouncements.id, id))
            .returning()
        )[0],
      );
      // Writes no entry when nothing changed.
      await this.record(tx, sectionId, id, {
        event: auditEvent.Updated,
        description: 'Updated class announcement',
        old: current,
        attributes: row,
      });
      return toClassAnnouncement(row, now);
    });
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  delete({ sectionId, id, userId }: Omit<AnnouncementTarget, 'now'>): Promise<boolean> {
    return this.database.transaction(
      async (tx) =>
        (await this.lockTaughtSection(tx, sectionId, userId)) &&
        (await this.isInSection(tx, sectionId, id)) &&
        (await deleteRecord(tx, this.lifecycle(sectionId), id)),
    );
  }

  /** Restoring a live post changes nothing, and logs nothing. */
  restore({ sectionId, id, userId, now }: AnnouncementTarget): Promise<ClassAnnouncement | null> {
    return this.database.transaction(async (tx) => {
      if (
        !(await this.lockTaughtSection(tx, sectionId, userId)) ||
        !(await this.isInSection(tx, sectionId, id))
      ) {
        return null;
      }
      const row = await restoreRecord(tx, this.lifecycle(sectionId), id);
      return row ? toClassAnnouncement(row, now) : null;
    });
  }

  /** Whether the section is live. Its teacher may have changed since the policy's check. */
  private async lockTaughtSection(tx: Transaction, id: string, userId: string): Promise<boolean> {
    const section = await findLive(tx, sections, id);
    if (!section) return false;
    if (!(await isTaughtBy(tx, section, userId))) throw new ForbiddenException();
    return true;
  }

  /** A post never changes section, so this needs no lock. */
  private async isInSection(tx: Transaction, sectionId: string, id: string): Promise<boolean> {
    const [row] = await tx
      .select({ id: classAnnouncements.id })
      .from(classAnnouncements)
      .where(and(eq(classAnnouncements.id, id), eq(classAnnouncements.sectionId, sectionId)));
    return row !== undefined;
  }

  private record(
    tx: Transaction,
    sectionId: string,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description' | 'old' | 'attributes'>,
  ) {
    return this.audit.record(tx, {
      subject: { type: auditSubjectType.ClassAnnouncement, id },
      ...entry,
      properties: { sectionId },
    });
  }

  private lifecycle(sectionId: string): CatalogRecords<typeof classAnnouncements> {
    return {
      table: classAnnouncements,
      noun: 'class announcement',
      record: (tx, id, entry) => this.record(tx, sectionId, id, entry),
    };
  }
}
