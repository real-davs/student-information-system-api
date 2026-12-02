import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateApplicantDto } from './dto/create-applicant.dto.js';
import type { UpdateApplicantDto } from './dto/update-applicant.dto.js';
import type { Applicant } from './entities/applicant.entity.js';
import { today } from '../lib/calendar.js';
import { can } from '../lib/permissions.js';
import { listScope } from '../lib/record-access.js';
import { found } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { ApplicantPolicy } from './applicant.policy.js';
import { type ApplicantListItem, applicantsList } from './applicants.list.js';
import { ApplicantsRepository } from './applicants.repository.js';

const NOT_FOUND = 'Applicant not found';

@Injectable()
export class ApplicantsService {
  private readonly timezone: string;

  constructor(
    private readonly applicantsRepository: ApplicantsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
    config: ConfigService,
  ) {
    this.timezone = config.getOrThrow<string>('app.timezone');
  }

  /** The profile belongs to whoever creates it. */
  async create(createApplicantDto: CreateApplicantDto): Promise<Applicant> {
    this.requirePastBirthDate(createApplicantDto);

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
    this.requirePastBirthDate(updateApplicantDto);

    return found(
      await this.applicantsRepository.update(
        { id, ...updateApplicantDto },
        { requireOpen: !can(user, 'applicants.update') },
      ),
      NOT_FOUND,
    );
  }

  /** Soft delete. Only the route's policy guards these: owners can't do them. */
  async remove(id: string): Promise<void> {
    if (!(await this.applicantsRepository.delete(id))) throw new NotFoundException(NOT_FOUND);
  }

  async restore(id: string): Promise<Applicant> {
    return found(await this.applicantsRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.applicantsRepository.forceDelete(id))) throw new NotFoundException(NOT_FOUND);
  }

  private user() {
    return this.context.requireUser();
  }

  /** Both are YYYY-MM-DD, which compares correctly as a string. */
  private requirePastBirthDate({ birthDate }: UpdateApplicantDto) {
    if (birthDate !== undefined && birthDate >= today(this.timezone)) {
      throw validationException([
        { message: 'The birth date must be before today', path: ['birthDate'] },
      ]);
    }
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string) {
    const guarded = await this.applicantsRepository.findById(id);

    if (
      !guarded ||
      !(await this.authorization.can(ApplicantPolicy, 'view', this.user(), guarded.access))
    ) {
      throw new NotFoundException(NOT_FOUND);
    }

    return guarded;
  }
}
