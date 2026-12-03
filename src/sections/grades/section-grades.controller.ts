import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import type { User } from '../../users/entities/user.entity.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { ApiRuleViolations, ApiValidationError } from '../../openapi/responses.js';
import { type SaveGradesDto, saveGradesSchema } from './dto/save-grades.dto.js';
import { type UnlockGradesDto, unlockGradesSchema } from './dto/unlock-grades.dto.js';
import { sectionGrades } from './entities/section-grades.entity.js';
import { GradePolicy } from './grade.policy.js';
import { SectionGradesService } from './section-grades.service.js';

/** Only the section's teacher writes and submits. The registrar reads any, and unlocks. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('sections/:sectionId/grades')
export class SectionGradesController {
  constructor(private readonly sectionGradesService: SectionGradesService) {}

  @ApiOkResponse({ standardSchema: sectionGrades })
  @Get()
  @Can(GradePolicy, 'read')
  findOne(@Param('sectionId') sectionId: string, @CurrentUser() caller: User) {
    return this.sectionGradesService.findOne(sectionId, caller);
  }

  /** Any part of the roster. Each row has a grade or `incomplete: true`, never both. */
  @ApiOkResponse({ standardSchema: sectionGrades })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.GradesLocked)
  @Put()
  @Can(GradePolicy, 'write')
  save(
    @Param('sectionId') sectionId: string,
    @Body({ schema: saveGradesSchema }) saveGradesDto: SaveGradesDto,
    @CurrentUser() caller: User,
  ) {
    return this.sectionGradesService.save(sectionId, saveGradesDto, caller);
  }

  /** Locks the grades. `grades-missing` lists the enrollments without one. */
  @ApiOkResponse({ standardSchema: sectionGrades })
  @ApiRuleViolations(ruleCode.GradesLocked, ruleCode.GradesMissing)
  @Post('submit')
  @HttpCode(200)
  @Can(GradePolicy, 'submit')
  submit(@Param('sectionId') sectionId: string, @CurrentUser() caller: User) {
    return this.sectionGradesService.submit(sectionId, caller);
  }

  @ApiOkResponse({ standardSchema: sectionGrades })
  @ApiValidationError()
  @Post('unlock')
  @HttpCode(200)
  @Can(GradePolicy, 'unlock')
  unlock(
    @Param('sectionId') sectionId: string,
    @Body({ schema: unlockGradesSchema }) unlockGradesDto: UnlockGradesDto,
  ) {
    return this.sectionGradesService.unlock(sectionId, unlockGradesDto);
  }
}
