import { Injectable } from '@nestjs/common';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { EnrollmentStatus } from '../enrollment-status/entities/enrollment-status.entity.js';
import type { Student } from '../entities/student.entity.js';
import type { OwnScheduleQueryDto } from './dto/own-schedule-query.dto.js';
import type {
  OwnAttendance,
  OwnCurriculum,
  OwnGrade,
  OwnRequirement,
  OwnScheduledClass,
} from './entities/own-records.entity.js';
import { found } from '../../lib/utils.js';
import { EnrollmentStatusRepository } from '../enrollment-status/enrollment-status.repository.js';
import { studentRequirementsList } from '../student-requirements/student-requirements.list.js';
import { StudentRequirementsRepository } from '../student-requirements/student-requirements.repository.js';
import { StudentsRepository } from '../students.repository.js';
import { toOwnRequirement } from './own-records.mapper.js';
import { OwnRecordsRepository } from './own-records.repository.js';

const NOT_FOUND = 'You have no student record';

/** The student is always the caller's own: no route takes a student id. */
@Injectable()
export class OwnRecordsService {
  constructor(
    private readonly ownRecordsRepository: OwnRecordsRepository,
    private readonly studentsRepository: StudentsRepository,
    private readonly studentRequirementsRepository: StudentRequirementsRepository,
    private readonly enrollmentStatusRepository: EnrollmentStatusRepository,
  ) {}

  async schedule(caller: User, { termId }: OwnScheduleQueryDto): Promise<OwnScheduledClass[]> {
    const { id } = await this.student(caller);
    return this.ownRecordsRepository.findSchedule(id, termId);
  }

  async grades(caller: User): Promise<OwnGrade[]> {
    const { id } = await this.student(caller);
    return this.ownRecordsRepository.findGrades(id);
  }

  async attendance(caller: User): Promise<OwnAttendance[]> {
    const { id } = await this.student(caller);
    return this.ownRecordsRepository.findAttendance(id);
  }

  async requirements(caller: User, query: ListQuery): Promise<Page<OwnRequirement>> {
    const { id } = await this.student(caller);
    const { data, meta } = await this.studentRequirementsRepository.findAll(
      id,
      studentRequirementsList.window(query, caller),
    );
    return { data: data.map(toOwnRequirement), meta };
  }

  async enrollmentStatus(caller: User): Promise<EnrollmentStatus> {
    const { id } = await this.student(caller);
    return found(await this.enrollmentStatusRepository.findByStudentId(id), NOT_FOUND);
  }

  async curriculum(caller: User): Promise<OwnCurriculum> {
    const { id, currentCurriculumId } = await this.student(caller);
    return this.ownRecordsRepository.findCurriculum(
      id,
      found(currentCurriculumId, 'You have no curriculum'),
    );
  }

  private async student(caller: User): Promise<Student> {
    return found(await this.studentsRepository.findByUserId(caller.id), NOT_FOUND);
  }
}
