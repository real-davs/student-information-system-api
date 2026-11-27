import { Injectable, NotFoundException } from "@nestjs/common";
import { CreateApplicationDto } from "./dto/create-application.dto.js";
import { UpdateApplicationDto } from "./dto/update-application.dto.js";
import { ApplicationsRepository } from "./applications.repository.js";
import { Application } from "./entities/application.entity.js";

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly applicationsRepository: ApplicationsRepository,
  ) {}

  create(createApplicationDto: CreateApplicationDto): Promise<Application> {
    return this.applicationsRepository.create(createApplicationDto);
  }

  findAll(): Promise<Application[]> {
    return this.applicationsRepository.findAll();
  }

  async findOne(id: string): Promise<Application> {
    const application = await this.applicationsRepository.findById(id);

    if (application === null) throw new NotFoundException();

    return application;
  }

  async update(
    id: string,
    updateApplicationDto: UpdateApplicationDto,
  ): Promise<Application> {
    const application = await this.applicationsRepository.update({
      id,
      ...updateApplicationDto,
    });

    if (application === null) throw new NotFoundException();

    return application;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.applicationsRepository.delete(id);

    if (!deleted) throw new NotFoundException();
  }
}
