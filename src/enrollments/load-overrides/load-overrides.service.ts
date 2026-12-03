import { Injectable } from '@nestjs/common';
import type { ListQuery, Page, ShowQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateLoadOverrideDto } from './dto/create-load-override.dto.js';
import type { UpdateLoadOverrideDto } from './dto/update-load-override.dto.js';
import type { LoadOverride } from './entities/load-override.entity.js';
import { found } from '../../lib/utils.js';
import { loadOverridesList } from './load-overrides.list.js';
import { LoadOverridesRepository } from './load-overrides.repository.js';

const NOT_FOUND = 'Load override not found';

@Injectable()
export class LoadOverridesService {
  constructor(private readonly loadOverridesRepository: LoadOverridesRepository) {}

  create(createLoadOverrideDto: CreateLoadOverrideDto, caller: User): Promise<LoadOverride> {
    return this.loadOverridesRepository.create({ ...createLoadOverrideDto, approvedBy: caller.id });
  }

  findAll(query: ListQuery, caller: User): Promise<Page<LoadOverride>> {
    return this.loadOverridesRepository.findAll(loadOverridesList.window(query, caller));
  }

  async findOne(id: string, query: ShowQuery, caller: User): Promise<LoadOverride> {
    const include = loadOverridesList.showIncludes(query, caller);
    return found(await this.loadOverridesRepository.findById(id, include), NOT_FOUND);
  }

  async update(
    id: string,
    updateLoadOverrideDto: UpdateLoadOverrideDto,
    caller: User,
  ): Promise<LoadOverride> {
    return found(
      await this.loadOverridesRepository.update({
        id,
        ...updateLoadOverrideDto,
        approvedBy: caller.id,
      }),
      NOT_FOUND,
    );
  }
}
