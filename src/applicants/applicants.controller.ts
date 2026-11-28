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

@Controller("applicants")
export class ApplicantsController {
  constructor(private readonly applicantsService: ApplicantsService) {}

  @Post()
  create(
    @Body({ schema: createApplicantSchema })
    createApplicantDto: CreateApplicantDto,
  ) {
    return this.applicantsService.create(createApplicantDto);
  }

  @Get()
  findAll() {
    return this.applicantsService.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.applicantsService.findOne(id);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicantSchema })
    updateApplicantDto: UpdateApplicantDto,
  ) {
    return this.applicantsService.update(id, updateApplicantDto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.applicantsService.remove(id);
  }
}
