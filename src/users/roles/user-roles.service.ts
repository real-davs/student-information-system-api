import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '../entities/user.entity.js';
import { role, type RoleEnum } from '../../lib/enums/role.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { UsersRepository } from '../users.repository.js';

/** Roles that reach other people's records. */
const STAFF: ReadonlySet<RoleEnum> = new Set([role.Registrar, role.Admin]);

/** Shared by the role routes and the `roles:grant` script. */
@Injectable()
export class UserRolesService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async grant(id: string, granted: RoleEnum): Promise<User> {
    const user = await this.find(id);

    // Anyone can sign up with any address, so staff must prove they own theirs.
    if (STAFF.has(granted) && !user.emailVerifiedAt) {
      throw new RuleViolation(
        ruleCode.EmailNotVerified,
        `Verify the email address before granting ${granted}.`,
      );
    }
    await this.usersRepository.grantRole(id, granted);

    return this.find(id);
  }

  async revoke(id: string, revoked: RoleEnum): Promise<User> {
    await this.find(id);
    await this.usersRepository.revokeRole(id, revoked);

    return this.find(id);
  }

  private async find(id: string): Promise<User> {
    const user = await this.usersRepository.findById(id);

    if (user === null) throw new NotFoundException();

    return user;
  }
}
