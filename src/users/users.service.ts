import { PasswordResetService, SessionService } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { User } from './entities/user.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { fullName } from '../lib/utils.js';
import { AccountStatusMailer } from './account-status/account-status.mailer.js';
import { usersList } from './users.list.js';
import { type StatusChange, UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly sessions: SessionService,
    private readonly passwordReset: PasswordResetService,
    private readonly accountStatusMailer: AccountStatusMailer,
  ) {}

  /**
   * A staff-created account: no password, and the roles given. The roles skip
   * the verified-email rule of `UserRolesService.grant()`: an admin typed the
   * address, and nobody can use the account until the welcome link sent there
   * sets a password, which also verifies the address.
   */
  async create(createUserDto: CreateUserDto): Promise<User> {
    const { email, roles, ...nameParts } = createUserDto;
    const user = await this.usersRepository.create({
      name: fullName(nameParts),
      email,
      passwordHash: null,
      roles,
    });

    // PasswordResetMailer sends the welcome email for an account with no password.
    this.passwordReset.request(user.email);

    return user;
  }

  async findAll(query: ListQuery, caller: User): Promise<Page<User>> {
    return this.usersRepository.findAll(usersList.window(query, caller));
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findById(id);

    if (user === null) throw new NotFoundException();

    return user;
  }

  async update(id: string, updateUserDto: UpdateUserDto): Promise<User> {
    const { email, ...nameParts } = updateUserDto;
    // updateUserSchema requires the last name whenever the first is sent.
    const { firstName, lastName } = nameParts;
    const name =
      firstName === undefined || lastName === undefined
        ? undefined
        : fullName({ ...nameParts, firstName, lastName });
    const user = await this.usersRepository.update({ id, email, name });

    if (user === null) throw new NotFoundException();

    return user;
  }

  /**
   * Ends every session too: the provider refuses a deactivated user anyway. The email
   * goes out after the commit, and only when the account was active.
   */
  async deactivate(id: string, caller: User): Promise<User> {
    if (caller.id === id) {
      throw new RuleViolation(
        ruleCode.CannotDeactivateSelf,
        "You can't deactivate your own account.",
      );
    }

    const { user, changed } = this.found(await this.usersRepository.deactivate(id));
    await this.sessions.revokeAll(id);
    if (changed) this.accountStatusMailer.deactivated(user);

    return user;
  }

  /** The email goes out after the commit, and only when the account was deactivated. */
  async activate(id: string): Promise<User> {
    const { user, changed } = this.found(await this.usersRepository.activate(id));
    if (changed) this.accountStatusMailer.reactivated(user);

    return user;
  }

  private found(change: StatusChange | null): StatusChange {
    if (change === null) throw new NotFoundException();

    return change;
  }
}
