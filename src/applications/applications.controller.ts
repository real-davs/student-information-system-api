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
} from "@nestjs/common";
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
import z from "zod";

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
  @Post()
  @Can(ApplicationPolicy, "create")
  create(
    @Body({ schema: createApplicationSchema })
    createApplicationDto: CreateApplicationDto,
  ) {
    return this.applicationsService.create(createApplicationDto);
  }

  @ApiOkResponse({ standardSchema: z.array(application) })
  @Get()
  @Can(ApplicationPolicy, "read")
  findAll() {
    return this.applicationsService.findAll();
  }

  @ApiOkResponse({ standardSchema: application })
  @Get(":id")
  @Can(ApplicationPolicy, "read")
  findOne(@Param("id") id: string) {
    return this.applicationsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: application })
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
  @Post(":id/submit")
  @HttpCode(200)
  @Can(ApplicationPolicy, "create")
  submit(@Param("id") id: string) {
    return this.applicationsService.submit(id);
  }

  @ApiOkResponse({ standardSchema: application })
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
  @Delete(":id")
  @Can(ApplicationPolicy, "change")
  remove(@Param("id") id: string) {
    return this.applicationsService.remove(id);
  }
}
