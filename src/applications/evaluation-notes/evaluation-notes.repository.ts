import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { EvaluationNote } from './entities/evaluation-note.entity.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { applications } from '../../database/schemas/applications/application.js';
import { evaluationNotes } from '../../database/schemas/applications/evaluation-note.js';
import { users } from '../../database/schemas/users/user.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { defined } from '../../lib/utils.js';
import { toEvaluationNote } from './evaluation-note.mapper.js';

export type CreateEvaluationNoteInput = Pick<EvaluationNote, 'applicationId' | 'authorId' | 'body'>;

/** Append-only: there is no update or delete, here or anywhere else. */
@Injectable()
export class EvaluationNotesRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /** A note at any status, decided included, on a live application. */
  async create({
    applicationId,
    authorId,
    body,
  }: CreateEvaluationNoteInput): Promise<EvaluationNote> {
    return this.database.transaction(async (tx) => {
      // A share lock: notes don't wait for each other, but a delete of the
      // application waits for the note, and the note for the delete.
      const [application] = await tx
        .select({ deletedAt: applications.deletedAt })
        .from(applications)
        .where(eq(applications.id, applicationId))
        .for('share');
      if (!application || application.deletedAt !== null) {
        throw new NotFoundException('Application not found');
      }

      const rows = await tx
        .insert(evaluationNotes)
        .values({ applicationId, authorId, body })
        .returning();
      const row = defined(rows[0]);
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.EvaluationNote, id: row.id },
        event: auditEvent.Created,
        description: 'Added evaluation note',
        attributes: row,
        properties: { applicationId },
      });

      const [author] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, authorId))
        .limit(1);

      return toEvaluationNote(row, defined(author).name);
    });
  }

  /** One page of one application's notes, each with its author's name. */
  async findAll(applicationId: string, window: ListWindow): Promise<Page<EvaluationNote>> {
    const where = and(eq(evaluationNotes.applicationId, applicationId), window.where);

    const [rows, totals] = await Promise.all([
      this.database
        .select({ note: evaluationNotes, authorName: users.name })
        .from(evaluationNotes)
        .innerJoin(users, eq(evaluationNotes.authorId, users.id))
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(evaluationNotes).where(where),
    ]);

    return toPage(
      rows.map(({ note, authorName }) => toEvaluationNote(note, authorName)),
      defined(totals[0]).total,
      window,
    );
  }

  /** Whether the application exists and isn't soft-deleted. */
  async applicationExists(applicationId: string): Promise<boolean> {
    const [row] = await this.database
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.id, applicationId), notDeleted(applications)))
      .limit(1);

    return row !== undefined;
  }
}
