import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateSubjectDto } from './dto/create-subject.dto.js';
import type { UpdateSubjectDto } from './dto/update-subject.dto.js';
import type { Subject } from './entities/subject.entity.js';
import { subjectsList } from './subjects.list.js';
import { SubjectsRepository } from './subjects.repository.js';

const found = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new NotFoundException('Subject not found');
  return value;
};

@Injectable()
export class SubjectsService {
  constructor(
    private readonly subjectsRepository: SubjectsRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  create(createSubjectDto: CreateSubjectDto): Promise<Subject> {
    return this.subjectsRepository.create(createSubjectDto);
  }

  findAll(query: ListQuery): Promise<Page<Subject>> {
    return this.subjectsRepository.findAll(subjectsList.window(query, this.context.requireUser()));
  }

  async findOne(id: string): Promise<Subject> {
    return found(await this.subjectsRepository.findById(id));
  }

  async update(id: string, updateSubjectDto: UpdateSubjectDto): Promise<Subject> {
    return found(await this.subjectsRepository.update({ id, ...updateSubjectDto }));
  }

  async remove(id: string): Promise<void> {
    if (!(await this.subjectsRepository.delete(id))) {
      throw new NotFoundException('Subject not found');
    }
  }

  async restore(id: string): Promise<Subject> {
    return found(await this.subjectsRepository.restore(id));
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.subjectsRepository.forceDelete(id))) {
      throw new NotFoundException('Subject not found');
    }
  }

  async activate(id: string): Promise<Subject> {
    return found(await this.subjectsRepository.activate(id));
  }

  async deactivate(id: string): Promise<Subject> {
    return found(await this.subjectsRepository.deactivate(id));
  }
}
