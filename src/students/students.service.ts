import { Injectable } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { ChangeCurriculumDto } from './dto/change-curriculum.dto.js';
import type { RecordConsentDto } from './dto/record-consent.dto.js';
import type { UpdateStudentDto } from './dto/update-student.dto.js';
import type { Student } from './entities/student.entity.js';
import { found } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { studentsList } from './students.list.js';
import { StudentsRepository } from './students.repository.js';

const NOT_FOUND = 'Student not found';

/** Students are created only by the admitting decision, and never deleted. */
@Injectable()
export class StudentsService {
  constructor(private readonly studentsRepository: StudentsRepository) {}

  findAll(query: ListQuery, caller: User): Promise<Page<Student>> {
    return this.studentsRepository.findAll(studentsList.window(query, caller));
  }

  async findOne(id: string): Promise<Student> {
    return found(await this.studentsRepository.findById(id), NOT_FOUND);
  }

  async me(caller: User): Promise<Student> {
    return found(
      await this.studentsRepository.findByUserId(caller.id),
      'You have no student record',
    );
  }

  async update(id: string, updateStudentDto: UpdateStudentDto): Promise<Student> {
    return found(await this.studentsRepository.update({ id, ...updateStudentDto }), NOT_FOUND);
  }

  async changeCurriculum(
    id: string,
    { curriculumId, reason }: ChangeCurriculumDto,
    caller: User,
  ): Promise<Student> {
    return found(
      await this.studentsRepository.changeCurriculum({
        id,
        curriculumId,
        reason,
        assignedBy: caller.id,
      }),
      NOT_FOUND,
    );
  }

  /** Only for the current privacy notice version: an outdated one is a 422. */
  async recordConsent(id: string, { version }: RecordConsentDto): Promise<Student> {
    if (version !== this.studentsRepository.privacyNoticeVersion) {
      throw validationException([
        { path: ['version'], message: 'Must be the current privacy notice version' },
      ]);
    }
    return found(await this.studentsRepository.recordConsent(id, version), NOT_FOUND);
  }
}
