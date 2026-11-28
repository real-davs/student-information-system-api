import { Authenticate } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { ApplicantPolicy } from "./applicant.policy.js";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from "@nestjs/common";
import { ruleCode } from "../lib/enums/rule-code.js";
import type { ListQuery } from "../lib/list-query.js";
import {
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from "../openapi/responses.js";
import { applicantListItem, applicantsList } from "./applicants.list.js";
import { ApplicantsService } from "./applicants.service.js";
import {
  type CreateApplicantDto,
  createApplicantSchema,
} from "./dto/create-applicant.dto.js";
import {
  updateApplicantSchema,
  type UpdateApplicantDto,
} from "./dto/update-applicant.dto.js";
import { applicant } from "./entities/applicant.entity.js";

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller("applicants")
export class ApplicantsController {
  constructor(private readonly applicantsService: ApplicantsService) {}

  @ApiCreatedResponse({ standardSchema: applicant })
  @Post()
  @Can(ApplicantPolicy, "create")
  create(
    @Body({ schema: createApplicantSchema })
    createApplicantDto: CreateApplicantDto,
  ) {
    return this.applicantsService.create(createApplicantDto);
  }

  @ApiOkResponse({ standardSchema: paginated(applicantListItem) })
  @ApiValidationError()
  @Get()
  @Can(ApplicantPolicy, "read")
  findAll(@Query({ schema: applicantsList.schema }) query: ListQuery) {
    return this.applicantsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: applicant })
  @Get(":id")
  @Can(ApplicantPolicy, "read")
  findOne(@Param("id") id: string) {
    return this.applicantsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: applicant })
  @ApiRuleViolations(ruleCode.ProfileLocked)
  @Patch(":id")
  @Can(ApplicantPolicy, "change")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicantSchema })
    updateApplicantDto: UpdateApplicantDto,
  ) {
    return this.applicantsService.update(id, updateApplicantDto);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.ProfileLocked)
  @Delete(":id")
  @Can(ApplicantPolicy, "change")
  remove(@Param("id") id: string) {
    return this.applicantsService.remove(id);
  }
}
