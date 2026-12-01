import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateApplicantDto } from './dto/create-applicant.dto.js';
import type { UpdateApplicantDto } from './dto/update-applicant.dto.js';
import type { Applicant } from './entities/applicant.entity.js';
import { can } from '../lib/permissions.js';
import { listScope } from '../lib/record-access.js';
import { ApplicantPolicy } from './applicant.policy.js';
import { type ApplicantListItem, applicantsList } from './applicants.list.js';
import { ApplicantsRepository } from './applicants.repository.js';

@Injectable()
export class ApplicantsService {
  constructor(
    private readonly applicantsRepository: ApplicantsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
  ) {}

  /** The profile belongs to whoever creates it. */
  create(createApplicantDto: CreateApplicantDto): Promise<Applicant> {
    return this.applicantsRepository.create({
      ...createApplicantDto,
      userId: this.user().id,
    });
  }

  findAll(query: ListQuery): Promise<Page<ApplicantListItem>> {
    const user = this.user();

    return this.applicantsRepository.findAll(
      applicantsList.window(query, user),
      listScope(user, 'applicants'),
    );
  }

  async findOne(id: string): Promise<Applicant> {
    return (await this.findVisible(id)).record;
  }

  async update(id: string, updateApplicantDto: UpdateApplicantDto): Promise<Applicant> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicantPolicy, 'update', user, access);

    const applicant = await this.applicantsRepository.update(
      { id, ...updateApplicantDto },
      { requireOpen: !can(user, 'applicants.update') },
    );

    if (applicant === null) throw new NotFoundException();

    return applicant;
  }

  async remove(id: string): Promise<void> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicantPolicy, 'delete', user, access);

    const deleted = await this.applicantsRepository.delete(id, {
      requireOpen: !can(user, 'applicants.delete'),
    });

    if (!deleted) throw new NotFoundException();
  }

  private user() {
    return this.context.requireUser();
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string) {
    const found = await this.applicantsRepository.findById(id);

    if (
      !found ||
      !(await this.authorization.can(ApplicantPolicy, 'view', this.user(), found.access))
    ) {
      throw new NotFoundException();
    }

    return found;
  }
}
