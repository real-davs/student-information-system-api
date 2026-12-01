import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateRequirementDto } from './dto/create-requirement.dto.js';
import type { UpdateRequirementDto } from './dto/update-requirement.dto.js';
import type { Requirement } from './entities/requirement.entity.js';
import { found } from '../lib/utils.js';
import { requirementsList } from './requirements.list.js';
import { RequirementsRepository } from './requirements.repository.js';

const NOT_FOUND = 'Requirement not found';

@Injectable()
export class RequirementsService {
  constructor(
    private readonly requirementsRepository: RequirementsRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  create(createRequirementDto: CreateRequirementDto): Promise<Requirement> {
    return this.requirementsRepository.create(createRequirementDto);
  }

  findAll(query: ListQuery): Promise<Page<Requirement>> {
    return this.requirementsRepository.findAll(
      requirementsList.window(query, this.context.requireUser()),
    );
  }

  async findOne(id: string): Promise<Requirement> {
    return found(await this.requirementsRepository.findById(id), NOT_FOUND);
  }

  async update(id: string, updateRequirementDto: UpdateRequirementDto): Promise<Requirement> {
    return found(
      await this.requirementsRepository.update({ id, ...updateRequirementDto }),
      NOT_FOUND,
    );
  }

  async remove(id: string): Promise<void> {
    if (!(await this.requirementsRepository.delete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async restore(id: string): Promise<Requirement> {
    return found(await this.requirementsRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.requirementsRepository.forceDelete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async activate(id: string): Promise<Requirement> {
    return found(await this.requirementsRepository.activate(id), NOT_FOUND);
  }

  async deactivate(id: string): Promise<Requirement> {
    return found(await this.requirementsRepository.deactivate(id), NOT_FOUND);
  }
}
