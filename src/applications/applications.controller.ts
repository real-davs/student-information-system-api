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

@Controller("applications")
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  create(
    @Body({ schema: createApplicationSchema })
    createApplicationDto: CreateApplicationDto,
  ) {
    return this.applicationsService.create(createApplicationDto);
  }

  @Get()
  findAll() {
    return this.applicationsService.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.applicationsService.findOne(id);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body({ schema: updateApplicationSchema })
    updateApplicationDto: UpdateApplicationDto,
  ) {
    return this.applicationsService.update(id, updateApplicationDto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.applicationsService.remove(id);
  }
}
