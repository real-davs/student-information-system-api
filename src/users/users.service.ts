import { Injectable, NotFoundException } from "@nestjs/common";
import { CreateUserDto } from "./dto/create-user.dto.js";
import { UpdateUserDto } from "./dto/update-user.dto.js";
import { UsersRepository } from "./users.repository.js";
import { User } from "./users.schema.js";
import { PasswordHasher } from "@nestjs/authentication";
import type { ListQuery, Page } from "../lib/list-query.js";
import { usersList } from "./users.list.js";

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const passwordHash = await this.passwordHasher.hash(createUserDto.password);
    return this.usersRepository.create({ ...createUserDto, passwordHash });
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
    const user = await this.usersRepository.update({ id, ...updateUserDto });

    if (user === null) throw new NotFoundException();

    return user;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.usersRepository.delete(id);

    if (!deleted) throw new NotFoundException();
  }
}
