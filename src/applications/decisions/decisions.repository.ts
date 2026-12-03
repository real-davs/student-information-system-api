import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { RecordAccess } from '../../lib/record-access.js';
import type { Decision } from './entities/decision.entity.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { applicationDecisions } from '../../database/schemas/applications/application-decision.js';
import { applications } from '../../database/schemas/applications/application.js';
import { curricula } from '../../database/schemas/catalog/curriculum.js';
import { students } from '../../database/schemas/students/student.js';
import { applicationDecision } from '../../lib/enums/application-decision.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { curriculumStatus } from '../../lib/enums/curriculum-status.js';
import { role } from '../../lib/enums/role.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { lockRow, notDeleted } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined, fullName } from '../../lib/utils.js';
import { insertPendingRequirements } from '../../students/student-requirements.js';
import { insertStudent } from '../../students/students.repository.js';
import { grantUserRole, updateUser } from '../../users/users.repository.js';
import { requireVerifiedDocuments } from '../application-documents/latest-documents.js';
import { requireDecidable } from './decision-rules.js';
import { toDecision } from './decision.mapper.js';

export type CreateDecisionInput = Pick<
  Decision,
  'applicationId' | 'decision' | 'reason' | 'decidedBy'
>;

type NewStudent = { id: string; studentNumber: string };

/** `student` is the new one, on an admission. */
export type Decided = { decision: Decision; student: NewStudent | null };

/** Append-only: there is no update or delete, here or anywhere else. */
@Injectable()
export class DecisionsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /**
   * Records the decision, sets the application's status and, on an admission,
   * creates the student, all or nothing. It locks the applicant, then the
   * application, in the order `submit()` does. `null` when the application is
   * missing or soft-deleted.
   */
  async create({
    applicationId,
    decision,
    reason,
    decidedBy,
  }: CreateDecisionInput): Promise<Decided | null> {
    return this.database.transaction(async (tx) => {
      const [owner] = await tx
        .select({ applicantId: applications.applicantId })
        .from(applications)
        .where(eq(applications.id, applicationId));
      if (!owner) return null;

      const applicant = defined(await lockRow(tx, applicants, owner.applicantId));
      const application = await lockRow(tx, applications, applicationId);
      if (!application || application.deletedAt !== null) return null;
      requireDecidable(application.status, decision);

      const row = defined(
        (
          await tx
            .insert(applicationDecisions)
            .values({ applicationId, decision, reason, decidedBy, decidedAt: new Date() })
            .returning()
        )[0],
      );
      const updated = defined(
        (
          await tx
            .update(applications)
            .set({ status: decision })
            .where(eq(applications.id, applicationId))
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Application, id: applicationId },
        event: auditEvent.Decided,
        description: 'Decided application',
        old: application,
        attributes: updated,
        properties: { applicationId, decisionId: row.id, decision, reason },
      });

      const student =
        decision === applicationDecision.Admitted
          ? await this.admit(tx, application, applicant, decidedBy)
          : null;

      return { decision: toDecision(row), student };
    });
  }

  /** One page of one application's decisions. */
  async findAll(applicationId: string, window: ListWindow): Promise<Page<Decision>> {
    const where = and(eq(applicationDecisions.applicationId, applicationId), window.where);

    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(applicationDecisions)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(applicationDecisions).where(where),
    ]);

    return toPage(rows.map(toDecision), defined(totals[0]).total, window);
  }

  /** Whose application it is. `null` when missing or soft-deleted. */
  async findAccess(applicationId: string): Promise<Pick<RecordAccess, 'ownerId'> | null> {
    const [row] = await this.database
      .select({ ownerId: applicants.userId })
      .from(applications)
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .where(and(eq(applications.id, applicationId), notDeleted(applications)))
      .limit(1);

    return row ?? null;
  }

  /** Returns the new student. A refusal rolls the whole decision back. */
  private async admit(
    tx: Transaction,
    application: typeof applications.$inferSelect,
    applicant: typeof applicants.$inferSelect,
    decidedBy: string,
  ): Promise<NewStudent> {
    const { id: applicantId, userId } = applicant;
    if (applicant.deletedAt !== null) {
      throw new RuleViolation(
        ruleCode.ApplicantProfileMissing,
        "The applicant's profile has been deleted.",
      );
    }

    // Moving a student to another course is a separate feature.
    const [existing] = await tx
      .select({ id: students.id })
      .from(students)
      .where(eq(students.userId, userId));
    if (existing) {
      throw new RuleViolation(ruleCode.AlreadyAdmitted, 'The applicant is already a student.');
    }
    await requireVerifiedDocuments(tx, application.id);

    const [curriculum] = await tx
      .select({ id: curricula.id })
      .from(curricula)
      .where(
        and(
          eq(curricula.courseId, application.courseId),
          eq(curricula.intakeSchoolYear, application.intakeSchoolYear),
          eq(curricula.status, curriculumStatus.Published),
        ),
      );
    if (!curriculum) {
      throw new RuleViolation(
        ruleCode.NoPublishedCurriculum,
        'No curriculum is published for the course and intake school year.',
      );
    }

    const student = await insertStudent(tx, this.audit, {
      userId,
      applicantId,
      courseId: application.courseId,
      admissionSchoolYear: application.intakeSchoolYear,
      curriculumId: curriculum.id,
      assignedBy: decidedBy,
    });
    // From now on the account holds the name of record.
    await updateUser(tx, this.audit, { id: userId, name: fullName(applicant) });
    await grantUserRole(tx, this.audit, userId, role.Student);
    await insertPendingRequirements(tx, this.audit, student.id);

    await this.audit.record(tx, {
      subject: { type: auditSubjectType.Application, id: application.id },
      event: auditEvent.Admitted,
      description: 'Admitted applicant',
      properties: {
        applicationId: application.id,
        studentId: student.id,
        studentNumber: student.studentNumber,
        curriculumId: curriculum.id,
      },
    });
    return { id: student.id, studentNumber: student.studentNumber };
  }
}
