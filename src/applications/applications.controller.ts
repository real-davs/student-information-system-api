import { Authenticate } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { ApplicationPolicy } from "./application.policy.js";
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
  HttpCode,
  Query,
} from "@nestjs/common";
import { ruleCode } from "../lib/enums/rule-code.js";
import type { ListQuery } from "../lib/list-query.js";
import {
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from "../openapi/responses.js";
import { applicationListItem, applicationsList } from "./applications.list.js";
import { ApplicationsService } from "./applications.service.js";
import {
  type CreateApplicationDto,
  createApplicationSchema,
} from "./dto/create-application.dto.js";
import {
  type UpdateApplicationDto,
  updateApplicationSchema,
} from "./dto/update-application.dto.js";
import { application } from "./entities/application.entity.js";

import {
  type ChangeApplicationStatusDto,
  changeApplicationStatusSchema,
} from "./dto/change-application-status.dto.js";

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller("applications")
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @ApiCreatedResponse({ standardSchema: application })
  @ApiRuleViolations(ruleCode.ApplicantProfileMissing)
  @Post()
  @Can(ApplicationPolicy, "create")
  create(
    @Body({ schema: createApplicationSchema })
    createApplicationDto: CreateApplicationDto,
  ) {
    return this.applicationsService.create(createApplicationDto);
  }

  @ApiOkResponse({ standardSchema: paginated(applicationListItem) })
  @ApiValidationError()
  @Get()
  @Can(ApplicationPolicy, "read")
  findAll(@Query({ schema: applicationsList.schema }) query: ListQuery) {
    return this.applicationsService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: application })
  @Get(":id")
  @Can(ApplicationPolicy, "read")
  findOne(@Param("id") id: string) {
    return this.applicationsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiRuleViolations(ruleCode.ApplicationNotDraft)
  @Patch(":id")
  @Can(ApplicationPolicy, "change")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicationSchema })
    updateApplicationDto: UpdateApplicationDto,
  ) {
    return this.applicationsService.update(id, updateApplicationDto);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiRuleViolations(ruleCode.ApplicationNotDraft, ruleCode.ConsentRequired)
  @Post(":id/submit")
  @HttpCode(200)
  @Can(ApplicationPolicy, "create")
  submit(@Param("id") id: string) {
    return this.applicationsService.submit(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @ApiRuleViolations(ruleCode.ApplicationNotSubmitted)
  @Patch(":id/status")
  @Can(ApplicationPolicy, "review")
  changeStatus(
    @Param("id") id: string,
    @Body({ schema: changeApplicationStatusSchema })
    changeApplicationStatusDto: ChangeApplicationStatusDto,
  ) {
    return this.applicationsService.changeStatus(
      id,
      changeApplicationStatusDto,
    );
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.ApplicationNotDraft)
  @Delete(":id")
  @Can(ApplicationPolicy, "change")
  remove(@Param("id") id: string) {
    return this.applicationsService.remove(id);
  }
}
