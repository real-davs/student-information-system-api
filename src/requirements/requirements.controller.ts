import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import {
  type CreateRequirementDto,
  createRequirementSchema,
} from './dto/create-requirement.dto.js';
import {
  type UpdateRequirementDto,
  updateRequirementSchema,
} from './dto/update-requirement.dto.js';
import { requirement } from './entities/requirement.entity.js';
import { RequirementPolicy } from './requirement.policy.js';
import { requirementsList } from './requirements.list.js';
import { RequirementsService } from './requirements.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('requirements')
export class RequirementsController {
  constructor(private readonly requirementsService: RequirementsService) {}

  @ApiCreatedResponse({ standardSchema: requirement })
  @ApiValidationError()
  @ApiConflict()
  @Post()
  @Can(RequirementPolicy, 'create')
  create(@Body({ schema: createRequirementSchema }) createRequirementDto: CreateRequirementDto) {
    return this.requirementsService.create(createRequirementDto);
  }

  @ApiOkResponse({ standardSchema: paginated(requirement) })
  @ApiValidationError()
  @Get()
  @Can(RequirementPolicy, 'view')
  findAll(@Query({ schema: requirementsList.schema }) query: ListQuery) {
    return this.requirementsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: requirement })
  @Get(':id')
  @Can(RequirementPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.requirementsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: requirement })
  @ApiValidationError()
  @ApiConflict()
  @Patch(':id')
  @Can(RequirementPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateRequirementSchema }) updateRequirementDto: UpdateRequirementDto,
  ) {
    return this.requirementsService.update(id, updateRequirementDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(RequirementPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.requirementsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: requirement })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(RequirementPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.requirementsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(RequirementPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.requirementsService.forceDelete(id);
  }

  @ApiOkResponse({ standardSchema: requirement })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(RequirementPolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.requirementsService.activate(id);
  }

  @ApiOkResponse({ standardSchema: requirement })
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(RequirementPolicy, 'deactivate')
  deactivate(@Param('id') id: string) {
    return this.requirementsService.deactivate(id);
  }
}
