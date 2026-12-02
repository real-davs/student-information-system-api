import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, exists, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import { requirements } from '../../database/schemas/catalog/requirement.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { students } from '../../database/schemas/students/student.js';
import { users } from '../../database/schemas/users/user.js';
import { studentRequirementStatus } from '../../lib/enums/student-requirement-status.js';
import { studentStatus } from '../../lib/enums/student-status.js';
import { isOwedItem } from '../student-requirements.js';

export type RequirementReminder = {
  studentId: string;
  email: string;
  name: string;
  /** What the student still owes, by code. */
  items: { name: string; rejected: boolean }[];
};

const isMissing = and(
  inArray(studentRequirements.status, [
    studentRequirementStatus.Pending,
    studentRequirementStatus.Rejected,
  ]),
  isOwedItem,
);

@Injectable()
export class RequirementRemindersRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  /**
   * The next `limit` students to remind, by id, after the student `after`: active
   * ones with an active account who are missing an active required item.
   */
  async findNext(after: string | null, limit: number): Promise<RequirementReminder[]> {
    const due = await this.database
      .select({ studentId: students.id, email: users.email, name: users.name })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(
        and(
          eq(students.status, studentStatus.Active),
          isNull(users.deactivatedAt),
          after === null ? undefined : gt(students.id, after),
          exists(
            this.database
              .select({ one: sql`1` })
              .from(studentRequirements)
              .innerJoin(requirements, eq(studentRequirements.requirementId, requirements.id))
              .where(and(eq(studentRequirements.studentId, students.id), isMissing)),
          ),
        ),
      )
      .orderBy(asc(students.id))
      .limit(limit);
    if (due.length === 0) return [];

    const missing = await this.database
      .select({
        studentId: studentRequirements.studentId,
        name: requirements.name,
        status: studentRequirements.status,
      })
      .from(studentRequirements)
      .innerJoin(requirements, eq(studentRequirements.requirementId, requirements.id))
      .where(
        and(
          inArray(
            studentRequirements.studentId,
            due.map(({ studentId }) => studentId),
          ),
          isMissing,
        ),
      )
      .orderBy(asc(requirements.code));

    return due.map((student) => ({
      ...student,
      items: missing
        .filter(({ studentId }) => studentId === student.studentId)
        .map(({ name, status }) => ({
          name,
          rejected: status === studentRequirementStatus.Rejected,
        })),
    }));
  }
}
