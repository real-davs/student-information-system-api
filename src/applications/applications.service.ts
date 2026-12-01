import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page, ShowQuery } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { ChangeApplicationStatusDto } from './dto/change-application-status.dto.js';
import type { CreateApplicationDto } from './dto/create-application.dto.js';
import type { UpdateApplicationDto } from './dto/update-application.dto.js';
import type { Application } from './entities/application.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { can } from '../lib/permissions.js';
import { listScope } from '../lib/record-access.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { found } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { ApplicationPolicy } from './application.policy.js';
import {
  type ApplicationDetail,
  type ApplicationInclude,
  applicationsList,
} from './applications.list.js';
import { ApplicationsRepository } from './applications.repository.js';

const NOT_FOUND = 'Application not found';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly applicationsRepository: ApplicationsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
  ) {}

  /**
   * A registrar may name the applicant. Everyone else's application goes under
   * their own profile, whatever they send.
   */
  async create({ applicantId, ...input }: CreateApplicationDto): Promise<Application> {
    const user = this.user();

    if (applicantId !== undefined && can(user, 'applications.create')) {
      return this.applicationsRepository.create(
        { ...input, applicantId, createdBy: user.id },
        { namedApplicant: true },
      );
    }

    if (!can(user, 'applications.createOwn')) {
      throw validationException([{ path: ['applicantId'], message: 'Name the applicant.' }]);
    }
    const ownId = await this.applicationsRepository.findApplicantId(user.id);

    if (ownId === null) {
      throw new RuleViolation(
        ruleCode.ApplicantProfileMissing,
        'Create your applicant profile first.',
      );
    }

    return this.applicationsRepository.create(
      { ...input, applicantId: ownId, createdBy: user.id },
      { namedApplicant: false },
    );
  }

  findAll(query: ListQuery): Promise<Page<ApplicationDetail>> {
    const user = this.user();

    return this.applicationsRepository.findAll(applicationsList.window(query, user), {
      ownerId: listScope(user, 'applications'),
      ...this.courseVisibility(user),
    });
  }

  async findOne(id: string, query: ShowQuery): Promise<ApplicationDetail> {
    const include = applicationsList.showIncludes(query, this.user());

    return (await this.findVisible(id, include)).record;
  }

  async update(id: string, updateApplicationDto: UpdateApplicationDto): Promise<Application> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicationPolicy, 'update', user, access);

    return found(
      await this.applicationsRepository.update(
        { id, ...updateApplicationDto },
        { requireOpen: !can(user, 'applications.update') },
      ),
      NOT_FOUND,
    );
  }

  async submit(id: string): Promise<Application> {
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicationPolicy, 'submit', this.user(), access);

    return found(await this.applicationsRepository.submit(id), NOT_FOUND);
  }

  async startReview(id: string): Promise<Application> {
    await this.authorizeReview(id);

    return found(await this.applicationsRepository.startReview(id), NOT_FOUND);
  }

  async changeStatus(id: string, { status }: ChangeApplicationStatusDto): Promise<Application> {
    await this.authorizeReview(id);

    return found(await this.applicationsRepository.changeStatus(id, status), NOT_FOUND);
  }

  /** Soft delete. Only the route's policy guards these: owners can't do them. */
  async remove(id: string): Promise<void> {
    if (!(await this.applicationsRepository.delete(id))) throw new NotFoundException(NOT_FOUND);
  }

  async restore(id: string): Promise<Application> {
    return found(await this.applicationsRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.applicationsRepository.forceDelete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  private user() {
    return this.context.requireUser();
  }

  private courseVisibility(user: User) {
    return { activeCoursesOnly: !can(user, 'courses.view') };
  }

  private async authorizeReview(id: string) {
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(ApplicationPolicy, 'changeStatus', this.user(), access);
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string, include: ReadonlySet<ApplicationInclude> = new Set()) {
    const user = this.user();
    const guarded = await this.applicationsRepository.findById(id, {
      include,
      ...this.courseVisibility(user),
    });

    if (
      !guarded ||
      !(await this.authorization.can(ApplicationPolicy, 'view', user, guarded.access))
    ) {
      throw new NotFoundException(NOT_FOUND);
    }

    return guarded;
  }
}
