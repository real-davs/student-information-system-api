import { Injectable } from '@nestjs/common';
import type { EnrollmentStatus } from './entities/enrollment-status.entity.js';
import { found } from '../../lib/utils.js';
import { EnrollmentStatusRepository } from './enrollment-status.repository.js';

@Injectable()
export class EnrollmentStatusService {
  constructor(private readonly enrollmentStatusRepository: EnrollmentStatusRepository) {}

  async findOne(studentId: string): Promise<EnrollmentStatus> {
    return found(
      await this.enrollmentStatusRepository.findByStudentId(studentId),
      'Student not found',
    );
  }
}
