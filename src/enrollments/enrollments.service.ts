import { Injectable } from '@nestjs/common';
import type { ListQuery, Page, ShowQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateEnrollmentDto } from './dto/create-enrollment.dto.js';
import type { DropEnrollmentDto } from './dto/drop-enrollment.dto.js';
import type { Enrollment } from './entities/enrollment.entity.js';
import { can } from '../lib/permissions.js';
import { found } from '../lib/utils.js';
import { enrollmentScope } from './enrollment-scope.js';
import { enrollmentsList } from './enrollments.list.js';
import { type EnrollmentAccess, EnrollmentsRepository } from './enrollments.repository.js';

const NOT_FOUND = 'Enrollment not found';

const accessOf = (caller: User): EnrollmentAccess => ({
  scope: enrollmentScope(caller),
  staff: can(caller, 'enrollments.view'),
});

@Injectable()
export class EnrollmentsService {
  constructor(private readonly enrollmentsRepository: EnrollmentsRepository) {}

  create(createEnrollmentDto: CreateEnrollmentDto, caller: User): Promise<Enrollment> {
    return this.enrollmentsRepository.enroll({ ...createEnrollmentDto, enrolledBy: caller.id });
  }

  findAll(query: ListQuery, caller: User): Promise<Page<Enrollment>> {
    return this.enrollmentsRepository.findAll(
      enrollmentsList.window(query, caller),
      accessOf(caller),
    );
  }

  async findOne(id: string, query: ShowQuery, caller: User): Promise<Enrollment> {
    const include = enrollmentsList.showIncludes(query, caller);
    return found(
      await this.enrollmentsRepository.findById(id, include, accessOf(caller)),
      NOT_FOUND,
    );
  }

  async drop(id: string, { reason }: DropEnrollmentDto): Promise<Enrollment> {
    return found(await this.enrollmentsRepository.drop(id, reason), NOT_FOUND);
  }
}
