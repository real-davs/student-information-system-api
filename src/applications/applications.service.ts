import { Injectable, NotFoundException } from "@nestjs/common";
import { ruleCode } from "../lib/enums/rule-code.js";
import { RuleViolation } from "../lib/rule-violation.js";
import type { ListQuery, Page } from "../lib/list-query.js";
import {
  type ApplicationListItem,
  applicationsList,
} from "./applications.list.js";
import { AuthenticationContext } from "@nestjs/authentication";
import { AuthorizationService } from "@nestjs/authorization";
import type { CreateApplicationDto } from "./dto/create-application.dto.js";
import type { UpdateApplicationDto } from "./dto/update-application.dto.js";
import type { ChangeApplicationStatusDto } from "./dto/change-application-status.dto.js";
import { ApplicationsRepository } from "./applications.repository.js";
import { ApplicationPolicy } from "./application.policy.js";
import type { Application } from "./entities/application.entity.js";
import { isAdmin, listScope } from "../lib/record-access.js";
import type { User } from "../users/users.schema.js";

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly applicationsRepository: ApplicationsRepository,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
  ) {}

  /** The application goes under the caller's own profile. */
  async create(
    createApplicationDto: CreateApplicationDto,
  ): Promise<Application> {
    const applicantId = await this.applicationsRepository.findApplicantId(
      this.user().id,
    );

    if (applicantId === null) {
      throw new RuleViolation(
        ruleCode.ApplicantProfileMissing,
        "Create your applicant profile first.",
      );
    }

    return this.applicationsRepository.create({
      ...createApplicationDto,
      applicantId,
    });
  }

  findAll(query: ListQuery): Promise<Page<ApplicationListItem>> {
    const user = this.user();

    return this.applicationsRepository.findAll(
      applicationsList.window(query, user),
      listScope(user),
    );
  }

  async findOne(id: string): Promise<Application> {
    return (await this.findVisible(id)).record;
  }

  async update(
    id: string,
    updateApplicationDto: UpdateApplicationDto,
  ): Promise<Application> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationPolicy,
      "update",
      user,
      access,
    );

    return this.found(
      await this.applicationsRepository.update(
        { id, ...updateApplicationDto },
        { requireOpen: !isAdmin(user) },
      ),
    );
  }

  async submit(id: string): Promise<Application> {
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationPolicy,
      "submit",
      this.user(),
      access,
    );

    return this.found(await this.applicationsRepository.submit(id));
  }

  async changeStatus(
    id: string,
    { status }: ChangeApplicationStatusDto,
  ): Promise<Application> {
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationPolicy,
      "changeStatus",
      this.user(),
      access,
    );

    return this.found(
      await this.applicationsRepository.changeStatus(id, status),
    );
  }

  async remove(id: string): Promise<void> {
    const user = this.user();
    const { access } = await this.findVisible(id);
    await this.authorization.authorize(
      ApplicationPolicy,
      "delete",
      user,
      access,
    );

    const deleted = await this.applicationsRepository.delete(id, {
      requireOpen: !isAdmin(user),
    });

    if (!deleted) throw new NotFoundException();
  }

  private user() {
    return this.context.requireUser();
  }

  /** `null` means the record went away after it was checked. */
  private found(application: Application | null): Application {
    if (application === null) throw new NotFoundException();

    return application;
  }

  /** Someone else's record is a 404, so it doesn't reveal that it exists. */
  private async findVisible(id: string) {
    const found = await this.applicationsRepository.findById(id);

    if (
      !found ||
      !(await this.authorization.can(
        ApplicationPolicy,
        "view",
        this.user(),
        found.access,
      ))
    ) {
      throw new NotFoundException();
    }

    return found;
  }
}
