import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Post, Body, Patch, Param, Delete, HttpCode, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { ApplicantPolicy } from './applicant.policy.js';
import { applicantListItem, applicantsList } from './applicants.list.js';
import { ApplicantsService } from './applicants.service.js';
import { type CreateApplicantDto, createApplicantSchema } from './dto/create-applicant.dto.js';
import { updateApplicantSchema, type UpdateApplicantDto } from './dto/update-applicant.dto.js';
import { applicant } from './entities/applicant.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('applicants')
export class ApplicantsController {
  constructor(private readonly applicantsService: ApplicantsService) {}

  @ApiCreatedResponse({ standardSchema: applicant })
  @ApiValidationError()
  @ApiConflict()
  @Post()
  @Can(ApplicantPolicy, 'create')
  create(
    @Body({ schema: createApplicantSchema })
    createApplicantDto: CreateApplicantDto,
  ) {
    return this.applicantsService.create(createApplicantDto);
  }

  @ApiOkResponse({ standardSchema: paginated(applicantListItem) })
  @ApiValidationError()
  @Get()
  @Can(ApplicantPolicy, 'read')
  findAll(@Query({ schema: applicantsList.schema }) query: ListQuery) {
    return this.applicantsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: applicant })
  @Get(':id')
  @Can(ApplicantPolicy, 'read')
  findOne(@Param('id') id: string) {
    return this.applicantsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: applicant })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ProfileLocked)
  @ApiConflict()
  @Patch(':id')
  @Can(ApplicantPolicy, 'change')
  update(
    @Param('id') id: string,
    @Body({ schema: updateApplicantSchema })
    updateApplicantDto: UpdateApplicantDto,
  ) {
    return this.applicantsService.update(id, updateApplicantDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(ApplicantPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.applicantsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: applicant })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(ApplicantPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.applicantsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(ApplicantPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.applicantsService.forceDelete(id);
  }
}
