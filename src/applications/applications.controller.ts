import { Authenticate } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { ApplicantRecordsPolicy } from "../auth/applicant-records.policy.js";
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

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Can(ApplicantRecordsPolicy, "manage")
@Controller("applications")
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @ApiCreatedResponse({ standardSchema: application })
  @Post()
  create(
    @Body({ schema: createApplicationSchema })
    createApplicationDto: CreateApplicationDto,
  ) {
    return this.applicationsService.create(createApplicationDto);
  }

  @ApiOkResponse({ standardSchema: z.array(application) })
  @Get()
  findAll() {
    return this.applicationsService.findAll();
  }

  @ApiOkResponse({ standardSchema: application })
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.applicationsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: application })
  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicationSchema })
    updateApplicationDto: UpdateApplicationDto,
  ) {
    return this.applicationsService.update(id, updateApplicationDto);
  }

  @ApiOkResponse()
  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.applicationsService.remove(id);
  }
}
