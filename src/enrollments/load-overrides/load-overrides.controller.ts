import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery, ShowQuery } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import { ApiConflict, ApiValidationError, paginated } from '../../openapi/responses.js';
import {
  type CreateLoadOverrideDto,
  createLoadOverrideSchema,
} from './dto/create-load-override.dto.js';
import {
  type UpdateLoadOverrideDto,
  updateLoadOverrideSchema,
} from './dto/update-load-override.dto.js';
import { loadOverride } from './entities/load-override.entity.js';
import { LoadOverridePolicy } from './load-override.policy.js';
import { loadOverridesList } from './load-overrides.list.js';
import { LoadOverridesService } from './load-overrides.service.js';

/** Approved unit limits, corrected with an update and never deleted. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('load-overrides')
export class LoadOverridesController {
  constructor(private readonly loadOverridesService: LoadOverridesService) {}

  @ApiCreatedResponse({ standardSchema: loadOverride })
  @ApiValidationError()
  @ApiConflict()
  @Post()
  @Can(LoadOverridePolicy, 'create')
  create(
    @Body({ schema: createLoadOverrideSchema }) createLoadOverrideDto: CreateLoadOverrideDto,
    @CurrentUser() caller: User,
  ) {
    return this.loadOverridesService.create(createLoadOverrideDto, caller);
  }

  @ApiOkResponse({ standardSchema: paginated(loadOverride) })
  @ApiValidationError()
  @Get()
  @Can(LoadOverridePolicy, 'view')
  findAll(
    @Query({ schema: loadOverridesList.schema }) query: ListQuery,
    @CurrentUser() caller: User,
  ) {
    return this.loadOverridesService.findAll(query, caller);
  }

  @ApiOkResponse({ standardSchema: loadOverride })
  @ApiValidationError()
  @Get(':id')
  @Can(LoadOverridePolicy, 'view')
  findOne(
    @Param('id') id: string,
    @Query({ schema: loadOverridesList.showSchema }) query: ShowQuery,
    @CurrentUser() caller: User,
  ) {
    return this.loadOverridesService.findOne(id, query, caller);
  }

  @ApiOkResponse({ standardSchema: loadOverride })
  @ApiValidationError()
  @Patch(':id')
  @Can(LoadOverridePolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateLoadOverrideSchema }) updateLoadOverrideDto: UpdateLoadOverrideDto,
    @CurrentUser() caller: User,
  ) {
    return this.loadOverridesService.update(id, updateLoadOverrideDto, caller);
  }
}
