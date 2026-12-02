import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable } from '@nestjs/common';
import type { ListQuery, Page } from '../../lib/list-query.js';
import type { User } from '../../users/entities/user.entity.js';
import type { CreateDecisionDto } from './dto/create-decision.dto.js';
import type { Decision, DecisionResult } from './entities/decision.entity.js';
import { defined, found } from '../../lib/utils.js';
import { StudentsRepository } from '../../students/students.repository.js';
import { ApplicationStatusMailer } from '../application-status/application-status.mailer.js';
import { DecisionPolicy } from './decision.policy.js';
import { decisionsList } from './decisions.list.js';
import { DecisionsRepository } from './decisions.repository.js';

const NOT_FOUND = 'Application not found';

@Injectable()
export class DecisionsService {
  constructor(
    private readonly decisionsRepository: DecisionsRepository,
    private readonly studentsRepository: StudentsRepository,
    private readonly applicationStatusMailer: ApplicationStatusMailer,
    private readonly authorization: AuthorizationService,
    private readonly context: AuthenticationContext<User>,
  ) {}

  async create(
    applicationId: string,
    { decision, reason }: CreateDecisionDto,
  ): Promise<DecisionResult> {
    const user = this.context.requireUser();
    const access = await this.findAccess(applicationId);
    await this.authorization.authorize(DecisionPolicy, 'decide', user, access);

    const decided = found(
      await this.decisionsRepository.create({
        applicationId,
        decision,
        reason: reason ?? null,
        decidedBy: user.id,
      }),
      NOT_FOUND,
    );
    this.applicationStatusMailer.decided(
      applicationId,
      decision,
      decided.student?.studentNumber ?? null,
    );
    if (decided.student === null) return decided.decision;

    const student = defined(await this.studentsRepository.findById(decided.student.id));
    return { ...decided.decision, student };
  }

  async findAll(applicationId: string, query: ListQuery): Promise<Page<Decision>> {
    const user = this.context.requireUser();
    await this.findAccess(applicationId);

    return this.decisionsRepository.findAll(applicationId, decisionsList.window(query, user));
  }

  private async findAccess(applicationId: string) {
    return found(await this.decisionsRepository.findAccess(applicationId), NOT_FOUND);
  }
}
