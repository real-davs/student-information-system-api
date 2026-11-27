import { Injectable, NotFoundException } from "@nestjs/common";
import { CreateApplicantDto } from "./dto/create-applicant.dto.js";
import { UpdateApplicantDto } from "./dto/update-applicant.dto.js";
import { ApplicantsRepository } from "./applicants.repository.js";
import { Applicant } from "./entities/applicant.entity.js";

@Injectable()
export class ApplicantsService {
  constructor(private readonly applicantsRepository: ApplicantsRepository) {}

  async create(createApplicantDto: CreateApplicantDto): Promise<Applicant> {
    return await this.applicantsRepository.create(createApplicantDto);
  }

  async findAll(): Promise<Applicant[]> {
    return await this.applicantsRepository.findAll();
  }

  async findOne(id: string): Promise<Applicant> {
    const applicant = await this.applicantsRepository.findById(id);

    if (applicant === null) throw new NotFoundException();

    return applicant;
  }

  async update(
    id: string,
    updateApplicantDto: UpdateApplicantDto,
  ): Promise<Applicant> {
    const applicant = await this.applicantsRepository.update({
      id,
      ...updateApplicantDto,
    });

    if (applicant === null) throw new NotFoundException();

    return applicant;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.applicantsRepository.delete(id);

    if (!deleted) throw new NotFoundException();
  }
}
