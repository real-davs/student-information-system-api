import { PasswordHasher } from '@nestjs/authentication';
import { ConflictException, Injectable } from '@nestjs/common';
import type { User } from '../../users/entities/user.entity.js';
import { UsersRepository } from '../../users/users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly passwordHasher: PasswordHasher,
    private readonly usersRepository: UsersRepository,
  ) {}

  async register(name: string, email: string, password: string): Promise<User> {
    if (await this.usersRepository.findByEmail(email)) {
      throw new ConflictException('Email is already registered.');
    }

    // The address is unverified: anyone can type any email into a sign-up form.
    return this.usersRepository.create({
      name,
      email,
      passwordHash: await this.passwordHasher.hash(password),
    });
  }

  /** The user, or `null` when the email or the password is wrong. */
  async verify(email: string, password: string): Promise<User | null> {
    const found = await this.usersRepository.findCredentials(email);

    // With no account (or no password), verify() checks a dummy hash, so the
    // response time does not reveal which emails are registered.
    const valid = await this.passwordHasher.verify(password, found?.password);
    if (!valid || !found?.password) {
      return null;
    }

    // The cost settings changed since this hash was stored: upgrade it now,
    // while we have the plaintext.
    if (this.passwordHasher.needsRehash(found.password)) {
      await this.usersRepository.updatePasswordHash(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return found.user;
  }
}
