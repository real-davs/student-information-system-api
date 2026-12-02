import { PasswordResetService, SessionService } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateTeacherDto } from './dto/create-teacher.dto.js';
import type { UpdateTeacherDto } from './dto/update-teacher.dto.js';
import type { Teacher } from './entities/teacher.entity.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { found } from '../lib/utils.js';
import { AccountStatusMailer } from '../users/account-status/account-status.mailer.js';
import { UsersService } from '../users/users.service.js';
import { teachersList } from './teachers.list.js';
import { TeachersRepository } from './teachers.repository.js';

const NOT_FOUND = 'Teacher not found';

/** Deleting a teacher deactivates their account, so nobody may do it to themselves. */
const refuseSelf = (teacher: Teacher, caller: User) => {
  if (teacher.userId === caller.id) {
    throw new RuleViolation(
      ruleCode.CannotDeactivateSelf,
      "You can't delete or deactivate your own teacher record.",
    );
  }
};

@Injectable()
export class TeachersService {
  constructor(
    private readonly teachersRepository: TeachersRepository,
    private readonly usersService: UsersService,
    private readonly sessions: SessionService,
    private readonly passwordReset: PasswordResetService,
    private readonly accountStatusMailer: AccountStatusMailer,
  ) {}

  /** The welcome email, with its set-password link, goes out after the commit. */
  async create(createTeacherDto: CreateTeacherDto): Promise<Teacher> {
    const teacher = await this.teachersRepository.create(createTeacherDto);

    // PasswordResetMailer sends the welcome email for an account with no password.
    this.passwordReset.request(teacher.email);

    return teacher;
  }

  findAll(query: ListQuery, caller: User): Promise<Page<Teacher>> {
    return this.teachersRepository.findAll(teachersList.window(query, caller));
  }

  async findOne(id: string): Promise<Teacher> {
    return found(await this.teachersRepository.findById(id), NOT_FOUND);
  }

  async me(caller: User): Promise<Teacher> {
    return found(
      await this.teachersRepository.findByUserId(caller.id),
      'You have no teacher record',
    );
  }

  /**
   * A changed email is the account's: it ends the teacher's sessions and sends a
   * verification link to the new address, as `UsersService.update` does.
   */
  async update(id: string, updateTeacherDto: UpdateTeacherDto): Promise<Teacher> {
    const before = await this.findOne(id);
    const teacher = found(
      await this.teachersRepository.update({ id, ...updateTeacherDto }),
      NOT_FOUND,
    );

    if (teacher.email !== before.email) {
      await this.usersService.afterEmailChange(await this.usersService.findOne(teacher.userId));
    }

    return teacher;
  }

  /** Soft delete. Deactivates the account, ending its sessions. */
  async remove(id: string, caller: User): Promise<void> {
    refuseSelf(await this.findOne(id), caller);

    const removed = await this.teachersRepository.delete(id);
    if (removed === null) throw new NotFoundException(NOT_FOUND);

    await this.sessions.revokeAll(removed.teacher.userId);
    if (removed.account.changed) this.accountStatusMailer.deactivated(removed.account.user);
  }

  async restore(id: string): Promise<Teacher> {
    return found(await this.teachersRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.teachersRepository.forceDelete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  /** Through the account: sessions end, and the account emails go out. */
  async deactivate(id: string, caller: User): Promise<Teacher> {
    const teacher = await this.findOne(id);
    refuseSelf(teacher, caller);
    await this.usersService.deactivate(teacher.userId, caller);

    return this.findOne(id);
  }

  async activate(id: string): Promise<Teacher> {
    const teacher = await this.findOne(id);
    await this.usersService.activate(teacher.userId);

    return this.findOne(id);
  }
}
