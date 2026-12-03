import type { StoredUpload } from '@nestjs/storage';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import z from 'zod';
import type { ListQuery } from '../lib/list-query.js';
import { downloadLink } from '../files/download-link.js';
import { acceptUpload, fileFolder, fileKind } from '../files/file-kinds.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiUpload,
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { DepartmentPolicy } from './department.policy.js';
import { departmentsList } from './departments.list.js';
import { DepartmentsService } from './departments.service.js';
import { type AssignHeadDto, assignHeadSchema } from './dto/assign-head.dto.js';
import { type CreateDepartmentDto, createDepartmentSchema } from './dto/create-department.dto.js';
import { type UpdateDepartmentDto, updateDepartmentSchema } from './dto/update-department.dto.js';
import { departmentTreeNode } from './entities/department-tree.entity.js';
import { department } from './entities/department.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @ApiCreatedResponse({ standardSchema: department })
  @ApiValidationError()
  @ApiConflict()
  @Post()
  @Can(DepartmentPolicy, 'create')
  create(@Body({ schema: createDepartmentSchema }) createDepartmentDto: CreateDepartmentDto) {
    return this.departmentsService.create(createDepartmentDto);
  }

  @ApiOkResponse({ standardSchema: paginated(department) })
  @ApiValidationError()
  @Get()
  @Can(DepartmentPolicy, 'view')
  findAll(@Query({ schema: departmentsList.schema }) query: ListQuery) {
    return this.departmentsService.findAll(query);
  }

  // Before `:id`, which would take "tree" as an id.
  @ApiOkResponse({ standardSchema: z.array(departmentTreeNode) })
  @Get('tree')
  @Can(DepartmentPolicy, 'view')
  tree() {
    return this.departmentsService.tree();
  }

  @ApiOkResponse({ standardSchema: department })
  @Get(':id')
  @Can(DepartmentPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.departmentsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: department })
  @ApiValidationError()
  @ApiConflict()
  @Patch(':id')
  @Can(DepartmentPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateDepartmentSchema }) updateDepartmentDto: UpdateDepartmentDto,
  ) {
    return this.departmentsService.update(id, updateDepartmentDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(DepartmentPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.departmentsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: department })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(DepartmentPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.departmentsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(DepartmentPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.departmentsService.forceDelete(id);
  }

  @ApiOkResponse({ standardSchema: department })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(DepartmentPolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.departmentsService.activate(id);
  }

  @ApiOkResponse({ standardSchema: department })
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(DepartmentPolicy, 'deactivate')
  deactivate(@Param('id') id: string) {
    return this.departmentsService.deactivate(id);
  }

  // The guard runs before the interceptor, so a caller who may not change the
  // department never gets a file stored.
  @ApiOkResponse({ standardSchema: department })
  @ApiUpload(fileKind.logo)
  @Post(':id/logo')
  @HttpCode(200)
  @Can(DepartmentPolicy, 'update')
  @UseInterceptors(acceptUpload(fileKind.logo, fileFolder.departmentLogos))
  replaceLogo(@Param('id') id: string, @UploadedFile() file: StoredUpload | undefined) {
    if (!file) {
      throw new BadRequestException('Attach the logo as the "file" field');
    }
    return this.departmentsService.replaceLogo(id, file);
  }

  @ApiOkResponse({ standardSchema: downloadLink })
  @Get(':id/logo')
  @Can(DepartmentPolicy, 'view')
  logo(@Param('id') id: string) {
    return this.departmentsService.logo(id);
  }

  @ApiOkResponse({ standardSchema: department })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.HeadNotInDepartment)
  @Post(':id/assign-head')
  @HttpCode(200)
  @Can(DepartmentPolicy, 'assignHead')
  assignHead(
    @Param('id') id: string,
    @Body({ schema: assignHeadSchema }) { headUserId }: AssignHeadDto,
  ) {
    return this.departmentsService.assignHead(id, headUserId);
  }
}
