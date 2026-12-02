import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { ApiValidationError } from '../openapi/responses.js';
import { AdmissionsSummaryPolicy } from './admissions-summary.policy.js';
import { AdmissionsSummaryService } from './admissions-summary.service.js';
import {
  type AdmissionsSummaryQueryDto,
  admissionsSummaryQuerySchema,
} from './dto/admissions-summary-query.dto.js';
import { admissionsSummary } from './entities/admissions-summary.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('admissions/summary')
export class AdmissionsSummaryController {
  constructor(private readonly admissionsSummaryService: AdmissionsSummaryService) {}

  @ApiOkResponse({ standardSchema: admissionsSummary })
  @ApiValidationError()
  @Get()
  @Can(AdmissionsSummaryPolicy, 'read')
  find(@Query({ schema: admissionsSummaryQuerySchema }) query: AdmissionsSummaryQueryDto) {
    return this.admissionsSummaryService.find(query);
  }
}
