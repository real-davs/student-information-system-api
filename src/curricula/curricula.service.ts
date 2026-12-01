import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateCurriculumDto } from './dto/create-curriculum.dto.js';
import type { UpdateCurriculumDto } from './dto/update-curriculum.dto.js';
import type { Curriculum } from './entities/curriculum.entity.js';
import { can } from '../lib/permissions.js';
import { found } from '../lib/utils.js';
import { curriculaList } from './curricula.list.js';
import { CurriculaRepository } from './curricula.repository.js';

export const CURRICULUM_NOT_FOUND = 'Curriculum not found';

@Injectable()
export class CurriculaService {
  constructor(
    private readonly curriculaRepository: CurriculaRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  create(createCurriculumDto: CreateCurriculumDto): Promise<Curriculum> {
    return this.curriculaRepository.create(createCurriculumDto);
  }

  findAll(query: ListQuery): Promise<Page<Curriculum>> {
    return this.curriculaRepository.findAll(
      curriculaList.window(query, this.context.requireUser()),
    );
  }

  /** With its subjects and their requisites, for those who may read them. */
  async findOne(id: string): Promise<Curriculum> {
    const withSubjects = can(this.context.requireUser(), 'curriculumSubjects.view');

    return found(
      await this.curriculaRepository.findById(id, { withSubjects }),
      CURRICULUM_NOT_FOUND,
    );
  }

  async update(id: string, updateCurriculumDto: UpdateCurriculumDto): Promise<Curriculum> {
    return found(
      await this.curriculaRepository.update({ id, ...updateCurriculumDto }),
      CURRICULUM_NOT_FOUND,
    );
  }

  async remove(id: string): Promise<void> {
    if (!(await this.curriculaRepository.delete(id))) {
      throw new NotFoundException(CURRICULUM_NOT_FOUND);
    }
  }

  async propose(id: string): Promise<Curriculum> {
    return found(
      await this.curriculaRepository.propose(id, this.context.requireUser().id),
      CURRICULUM_NOT_FOUND,
    );
  }

  async returnToDraft(id: string): Promise<Curriculum> {
    return found(await this.curriculaRepository.returnToDraft(id), CURRICULUM_NOT_FOUND);
  }

  async publish(id: string): Promise<Curriculum> {
    return found(
      await this.curriculaRepository.publish(id, this.context.requireUser().id),
      CURRICULUM_NOT_FOUND,
    );
  }
}
