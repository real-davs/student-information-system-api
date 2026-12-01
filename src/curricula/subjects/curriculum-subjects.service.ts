import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateCurriculumSubjectDto } from './dto/create-curriculum-subject.dto.js';
import type { CreateRequisiteDto } from './dto/create-requisite.dto.js';
import type { UpdateCurriculumSubjectDto } from './dto/update-curriculum-subject.dto.js';
import type { CurriculumSubject } from './entities/curriculum-subject.entity.js';
import { found } from '../../lib/utils.js';
import { CURRICULUM_NOT_FOUND } from '../curricula.service.js';
import { CurriculumSubjectsRepository } from './curriculum-subjects.repository.js';

// One message for a missing curriculum or a subject not in it.
const NOT_FOUND = 'Curriculum subject not found';

@Injectable()
export class CurriculumSubjectsService {
  constructor(private readonly repository: CurriculumSubjectsRepository) {}

  async findAll(curriculumId: string): Promise<CurriculumSubject[]> {
    return found(await this.repository.findAll(curriculumId), CURRICULUM_NOT_FOUND);
  }

  async findOne(curriculumId: string, id: string): Promise<CurriculumSubject> {
    return found(await this.repository.findById(curriculumId, id), NOT_FOUND);
  }

  async create(curriculumId: string, dto: CreateCurriculumSubjectDto): Promise<CurriculumSubject> {
    return found(await this.repository.add(curriculumId, dto), CURRICULUM_NOT_FOUND);
  }

  async update(
    curriculumId: string,
    id: string,
    dto: UpdateCurriculumSubjectDto,
  ): Promise<CurriculumSubject> {
    return found(await this.repository.update(curriculumId, id, dto), NOT_FOUND);
  }

  async remove(curriculumId: string, id: string): Promise<void> {
    if (!(await this.repository.remove(curriculumId, id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async addRequisite(
    curriculumId: string,
    id: string,
    dto: CreateRequisiteDto,
  ): Promise<CurriculumSubject> {
    return found(await this.repository.addRequisite(curriculumId, id, dto), NOT_FOUND);
  }

  async removeRequisite(curriculumId: string, id: string, requisiteId: string): Promise<void> {
    if (!(await this.repository.removeRequisite(curriculumId, id, requisiteId))) {
      throw new NotFoundException('Requisite not found');
    }
  }
}
