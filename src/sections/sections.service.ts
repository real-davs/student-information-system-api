import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page, ShowQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { AssignTeacherDto } from './dto/assign-teacher.dto.js';
import type { CreateSectionDto } from './dto/create-section.dto.js';
import type { UpdateSectionDto } from './dto/update-section.dto.js';
import type { Section } from './entities/section.entity.js';
import { found } from '../lib/utils.js';
import { sectionsList } from './sections.list.js';
import { SectionsRepository } from './sections.repository.js';

const NOT_FOUND = 'Section not found';

@Injectable()
export class SectionsService {
  constructor(private readonly sectionsRepository: SectionsRepository) {}

  create(createSectionDto: CreateSectionDto): Promise<Section> {
    return this.sectionsRepository.create(createSectionDto);
  }

  findAll(query: ListQuery, caller: User): Promise<Page<Section>> {
    return this.sectionsRepository.findAll(sectionsList.window(query, caller));
  }

  async findOne(id: string, query: ShowQuery, caller: User): Promise<Section> {
    const include = sectionsList.showIncludes(query, caller);
    return found(await this.sectionsRepository.findById(id, include), NOT_FOUND);
  }

  async update(id: string, updateSectionDto: UpdateSectionDto): Promise<Section> {
    return found(await this.sectionsRepository.update({ id, ...updateSectionDto }), NOT_FOUND);
  }

  async assignTeacher(id: string, { teacherId }: AssignTeacherDto): Promise<Section> {
    return found(await this.sectionsRepository.assignTeacher(id, teacherId), NOT_FOUND);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.sectionsRepository.delete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async restore(id: string): Promise<Section> {
    return found(await this.sectionsRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.sectionsRepository.forceDelete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }
}
