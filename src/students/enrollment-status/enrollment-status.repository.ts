import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { EnrollmentStatus } from './entities/enrollment-status.entity.js';
import { students } from '../../database/schemas/students/student.js';
import { determineEnrollmentClearance } from '../enrollment-clearance.js';

/** Computed on request and never stored. */
@Injectable()
export class EnrollmentStatusRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly config: ConfigService,
  ) {}

  /** `null` when the student is missing. */
  async findByStudentId(studentId: string): Promise<EnrollmentStatus | null> {
    const [student] = await this.database
      .select({ id: students.id, consentVersion: students.consentVersion })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    if (!student) return null;

    return determineEnrollmentClearance(
      this.database,
      student,
      this.config.getOrThrow<string>('app.privacyNoticeVersion'),
    );
  }
}
