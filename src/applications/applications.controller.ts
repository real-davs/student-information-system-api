import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Post, Body, Patch, Param, Delete, HttpCode, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery, ShowQuery } from '../lib/list-query.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError, paginated } from '../openapi/responses.js';
import { ApplicationPolicy } from './application.policy.js';
import { applicationDetail, applicationsList } from './applications.list.js';
import { ApplicationsService } from './applications.service.js';
import {
  type ChangeApplicationStatusDto,
  changeApplicationStatusSchema,
} from './dto/change-application-status.dto.js';
import {
  type CreateApplicationDto,
  createApplicationSchema,
} from './dto/create-application.dto.js';
import {
  type SubmitApplicationDto,
  submitApplicationSchema,
} from './dto/submit-application.dto.js';
import {
  type UpdateApplicationDto,
  updateApplicationSchema,
} from './dto/update-application.dto.js';
import { application } from './entities/application.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @ApiCreatedResponse({ standardSchema: application })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ApplicantProfileMissing, ruleCode.RecordDeactivated)
  @Post()
  @Can(ApplicationPolicy, 'create')
  create(
    @Body({ schema: createApplicationSchema })
    createApplicationDto: CreateApplicationDto,
  ) {
    return this.applicationsService.create(createApplicationDto);
  }

  @ApiOkResponse({ standardSchema: paginated(applicationDetail) })
  @ApiValidationError()
  @Get()
  @Can(ApplicationPolicy, 'read')
  findAll(@Query({ schema: applicationsList.schema }) query: ListQuery) {
    return this.applicationsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: applicationDetail })
  @ApiValidationError()
  @Get(':id')
  @Can(ApplicationPolicy, 'read')
  findOne(
    @Param('id') id: string,
    @Query({ schema: applicationsList.showSchema }) query: ShowQuery,
  ) {
    return this.applicationsService.findOne(id, query);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ApplicationNotDraft, ruleCode.RecordDeactivated)
  @Patch(':id')
  @Can(ApplicationPolicy, 'change')
  update(
    @Param('id') id: string,
    @Body({ schema: updateApplicationSchema })
    updateApplicationDto: UpdateApplicationDto,
  ) {
    return this.applicationsService.update(id, updateApplicationDto);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiValidationError()
  @ApiRuleViolations(
    ruleCode.ApplicationNotDraft,
    ruleCode.RecordDeactivated,
    ruleCode.ApplicantProfileMissing,
  )
  @Post(':id/submit')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'submitSome')
  // The body is only the consent, which the schema requires: nothing to pass on.
  submit(
    @Param('id') id: string,
    @Body({ schema: submitApplicationSchema }) _consent: SubmitApplicationDto,
  ) {
    return this.applicationsService.submit(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiRuleViolations(ruleCode.ApplicationNotSubmitted)
  @Post(':id/start-review')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  startReview(@Param('id') id: string) {
    return this.applicationsService.startReview(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.ApplicationNotSubmitted)
  @Patch(':id/status')
  @Can(ApplicationPolicy, 'review')
  changeStatus(
    @Param('id') id: string,
    @Body({ schema: changeApplicationStatusSchema })
    changeApplicationStatusDto: ChangeApplicationStatusDto,
  ) {
    return this.applicationsService.changeStatus(id, changeApplicationStatusDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(ApplicationPolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.applicationsService.remove(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.applicationsService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @Delete(':id/force')
  @Can(ApplicationPolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.applicationsService.forceDelete(id);
  }
}
