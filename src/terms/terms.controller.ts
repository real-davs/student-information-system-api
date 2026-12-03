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
import { type CreateTermDto, createTermSchema } from './dto/create-term.dto.js';
import { type UpdateTermDto, updateTermSchema } from './dto/update-term.dto.js';
import { term } from './entities/term.entity.js';
import { TermPolicy } from './term.policy.js';
import { termsList } from './terms.list.js';
import { TermsService } from './terms.service.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('terms')
export class TermsController {
  constructor(private readonly termsService: TermsService) {}

  @ApiCreatedResponse({ standardSchema: term })
  @ApiValidationError()
  @ApiConflict()
  @Post()
  @Can(TermPolicy, 'create')
  create(@Body({ schema: createTermSchema }) createTermDto: CreateTermDto) {
    return this.termsService.create(createTermDto);
  }

  @ApiOkResponse({ standardSchema: paginated(term) })
  @ApiValidationError()
  @Get()
  @Can(TermPolicy, 'view')
  findAll(@Query({ schema: termsList.schema }) query: ListQuery) {
    return this.termsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: term })
  @Get(':id')
  @Can(TermPolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.termsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: term })
  @ApiValidationError()
  @ApiConflict()
  @Patch(':id')
  @Can(TermPolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateTermSchema }) updateTermDto: UpdateTermDto,
  ) {
    return this.termsService.update(id, updateTermDto);
  }

  /** A hard delete. */
  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.TermIsCurrent)
  @ApiConflict()
  @Delete(':id')
  @Can(TermPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.termsService.remove(id);
  }

  /** Makes this the current term, unsetting the previous one. */
  @ApiOkResponse({ standardSchema: term })
  @Post(':id/current')
  @HttpCode(200)
  @Can(TermPolicy, 'setCurrent')
  setCurrent(@Param('id') id: string) {
    return this.termsService.setCurrent(id);
  }
}
