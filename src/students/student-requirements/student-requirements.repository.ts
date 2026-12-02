import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, desc, eq, getColumns, inArray } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { RequirementReview } from './entities/requirement-review.entity.js';
import type { RequirementUpload } from './entities/requirement-upload.entity.js';
import type { StudentRequirement } from './entities/student-requirement.entity.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { requirements } from '../../database/schemas/catalog/requirement.js';
import { requirementReviews } from '../../database/schemas/students/requirement-review.js';
import { requirementUploads } from '../../database/schemas/students/requirement-upload.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { students } from '../../database/schemas/students/student.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import {
  studentRequirementStatus,
  type StudentRequirementStatusEnum,
} from '../../lib/enums/student-requirement-status.js';
import { lockRow } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { defined } from '../../lib/utils.js';
import { insertPendingRequirements, type StudentRequirementRow } from '../student-requirements.js';
import {
  toRequirementReview,
  toRequirementUpload,
  toStudentRequirement,
} from './student-requirement.mapper.js';

/** The student's row, as the route names it: one of another student counts as missing. */
type RowKey = { studentId: string; studentRequirementId: string };

export type CreateRequirementUploadInput = RowKey &
  Pick<RequirementUpload, 'originalName' | 'mimeType' | 'sizeBytes' | 'uploadedBy'> & {
    path: string; // The storage key: saved, never returned.
  };

export type CreateRequirementReviewInput = RowKey &
  Pick<RequirementReview, 'decision' | 'remarks' | 'reviewedBy'>;

type JoinedRow = {
  row: StudentRequirementRow;
  item: typeof requirements.$inferSelect;
};

/** Uploads and reviews are append-only: there is no update or delete, here or anywhere else. */
@Injectable()
export class StudentRequirementsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  async studentExists(studentId: string): Promise<boolean> {
    const [row] = await this.database
      .select({ id: students.id })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    return row !== undefined;
  }

  /** One page of one student's rows, each with its catalog item and latest upload and review. */
  async findAll(studentId: string, window: ListWindow): Promise<Page<StudentRequirement>> {
    const where = and(eq(studentRequirements.studentId, studentId), window.where);

    const [rows, totals] = await Promise.all([
      this.select(this.database)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(studentRequirements).where(where),
    ]);

    return toPage(await this.withLatest(rows), defined(totals[0]).total, window);
  }

  /**
   * Adds the rows the student is missing, and returns only those, by code. The
   * student is locked first, so two syncs take turns. `null` when the student is missing.
   */
  async sync(studentId: string): Promise<StudentRequirement[] | null> {
    return this.database.transaction(async (tx) => {
      if (!(await lockRow(tx, students, studentId))) return null;

      const added = await insertPendingRequirements(tx, this.audit, studentId);
      if (added.length === 0) return [];

      const rows = await this.select(tx)
        .where(
          inArray(
            studentRequirements.id,
            added.map(({ id }) => id),
          ),
        )
        .orderBy(asc(requirements.code));
      // Just added, so nothing is uploaded or reviewed yet.
      return rows.map(({ row, item }) => toStudentRequirement(row, item, undefined, undefined));
    });
  }

  /** Saves the upload and makes the row `submitted`. `null` when the row is missing. */
  async createUpload({
    studentId,
    studentRequirementId,
    originalName,
    path,
    mimeType,
    sizeBytes,
    uploadedBy,
  }: CreateRequirementUploadInput): Promise<RequirementUpload | null> {
    return this.database.transaction(async (tx) => {
      const current = await this.lock(tx, { studentId, studentRequirementId });
      if (!current) return null;

      const row = defined(
        (
          await tx
            .insert(requirementUploads)
            .values({ studentRequirementId, originalName, path, mimeType, sizeBytes, uploadedBy })
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.RequirementUpload, id: row.id },
        event: auditEvent.Created,
        description: 'Uploaded student requirement',
        attributes: row,
        properties: { studentId },
      });
      await this.setStatus(tx, current, studentRequirementStatus.Submitted);

      return toRequirementUpload(row);
    });
  }

  /** Saves the review and gives the row its decision. `null` when the row is missing. */
  async createReview({
    studentId,
    studentRequirementId,
    decision,
    remarks,
    reviewedBy,
  }: CreateRequirementReviewInput): Promise<RequirementReview | null> {
    return this.database.transaction(async (tx) => {
      const current = await this.lock(tx, { studentId, studentRequirementId });
      if (!current) return null;

      const row = defined(
        (
          await tx
            .insert(requirementReviews)
            .values({ studentRequirementId, decision, remarks, reviewedBy })
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.RequirementReview, id: row.id },
        event: auditEvent.Created,
        description: 'Reviewed student requirement',
        attributes: row,
        properties: { studentId },
      });
      await this.setStatus(tx, current, decision);

      return toRequirementReview(row);
    });
  }

  /** The stored file of one upload, for the service's download link: never for a response. */
  async findUploadFile(
    { studentId, studentRequirementId }: RowKey,
    uploadId: string,
  ): Promise<{ key: string; originalName: string } | null> {
    const [row] = await this.database
      .select({ key: requirementUploads.path, originalName: requirementUploads.originalName })
      .from(requirementUploads)
      .innerJoin(
        studentRequirements,
        eq(requirementUploads.studentRequirementId, studentRequirements.id),
      )
      .where(
        and(
          eq(requirementUploads.id, uploadId),
          eq(studentRequirements.id, studentRequirementId),
          eq(studentRequirements.studentId, studentId),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  private select(database: Database | Transaction) {
    return database
      .select({ row: getColumns(studentRequirements), item: getColumns(requirements) })
      .from(studentRequirements)
      .innerJoin(requirements, eq(studentRequirements.requirementId, requirements.id));
  }

  private async withLatest(rows: JoinedRow[]): Promise<StudentRequirement[]> {
    if (rows.length === 0) return [];
    const ids = rows.map(({ row }) => row.id);

    const [uploads, reviews] = await Promise.all([
      this.database
        .selectDistinctOn([requirementUploads.studentRequirementId])
        .from(requirementUploads)
        .where(inArray(requirementUploads.studentRequirementId, ids))
        .orderBy(
          requirementUploads.studentRequirementId,
          desc(requirementUploads.createdAt),
          desc(requirementUploads.id),
        ),
      this.database
        .selectDistinctOn([requirementReviews.studentRequirementId])
        .from(requirementReviews)
        .where(inArray(requirementReviews.studentRequirementId, ids))
        .orderBy(
          requirementReviews.studentRequirementId,
          desc(requirementReviews.createdAt),
          desc(requirementReviews.id),
        ),
    ]);
    const uploadOf = new Map(uploads.map((upload) => [upload.studentRequirementId, upload]));
    const reviewOf = new Map(reviews.map((review) => [review.studentRequirementId, review]));

    return rows.map(({ row, item }) =>
      toStudentRequirement(row, item, uploadOf.get(row.id), reviewOf.get(row.id)),
    );
  }

  /** Locked, so an upload and a review take turns and the status follows the later one. */
  private async lock(
    tx: Transaction,
    { studentId, studentRequirementId }: RowKey,
  ): Promise<StudentRequirementRow | undefined> {
    const row = await lockRow(tx, studentRequirements, studentRequirementId);

    return row?.studentId === studentId ? row : undefined;
  }

  private async setStatus(
    tx: Transaction,
    current: StudentRequirementRow,
    status: StudentRequirementStatusEnum,
  ): Promise<void> {
    if (current.status === status) return;

    const [row] = await tx
      .update(studentRequirements)
      .set({ status })
      .where(eq(studentRequirements.id, current.id))
      .returning();
    await this.audit.record(tx, {
      subject: { type: auditSubjectType.StudentRequirement, id: current.id },
      event: auditEvent.Updated,
      description: 'Updated student requirement',
      old: current,
      attributes: defined(row),
      properties: { studentId: current.studentId },
    });
  }
}
