import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../../lib/list-query.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError, paginated } from '../../openapi/responses.js';
import { DecisionPolicy } from './decision.policy.js';
import { decisionsList } from './decisions.list.js';
import { DecisionsService } from './decisions.service.js';
import { type CreateDecisionDto, createDecisionSchema } from './dto/create-decision.dto.js';
import { decision, decisionResult } from './entities/decision.entity.js';

/** The registrar's decisions on an application. Append-only: no update or delete routes. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('applications/:applicationId/decisions')
export class DecisionsController {
  constructor(private readonly decisionsService: DecisionsService) {}

  @ApiCreatedResponse({ standardSchema: decisionResult })
  @ApiValidationError()
  @ApiRuleViolations(
    ruleCode.ApplicationNotSubmitted,
    ruleCode.AlreadyWaitlisted,
    ruleCode.ApplicationRejected,
    ruleCode.AlreadyAdmitted,
    ruleCode.DocumentsNotVerified,
    ruleCode.NoPublishedCurriculum,
    ruleCode.ApplicantProfileMissing,
  )
  @Post()
  @Can(DecisionPolicy, 'create')
  create(
    @Param('applicationId') applicationId: string,
    @Body({ schema: createDecisionSchema }) createDecisionDto: CreateDecisionDto,
  ) {
    return this.decisionsService.create(applicationId, createDecisionDto);
  }

  @ApiOkResponse({ standardSchema: paginated(decision) })
  @ApiValidationError()
  @Get()
  @Can(DecisionPolicy, 'read')
  findAll(
    @Param('applicationId') applicationId: string,
    @Query({ schema: decisionsList.schema }) query: ListQuery,
  ) {
    return this.decisionsService.findAll(applicationId, query);
  }
}
