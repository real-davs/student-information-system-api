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
} from "@nestjs/common";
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
import z from "zod";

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

  @ApiOkResponse({ standardSchema: z.array(applicant) })
  @Get()
  @Can(ApplicantPolicy, "read")
  findAll() {
    return this.applicantsService.findAll();
  }

  @ApiOkResponse({ standardSchema: applicant })
  @Get(":id")
  @Can(ApplicantPolicy, "read")
  findOne(@Param("id") id: string) {
    return this.applicantsService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: applicant })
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
  @Delete(":id")
  @Can(ApplicantPolicy, "change")
  remove(@Param("id") id: string) {
    return this.applicantsService.remove(id);
  }
}
