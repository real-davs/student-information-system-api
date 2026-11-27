import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ForbiddenException,
  HttpCode,
} from "@nestjs/common";
import { type User } from "./users.schema.js";
import { UsersService } from "./users.service.js";
import { type CreateUserDto, createUserSchema } from "./dto/create-user.dto.js";
import { updateUserSchema, type UpdateUserDto } from "./dto/update-user.dto.js";
import { Authenticate, CurrentUser } from "@nestjs/authentication";

@Authenticate({ verifiedEmail: true })
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Body({ schema: createUserSchema }) createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body({ schema: updateUserSchema }) updateUserDto: UpdateUserDto,
    @CurrentUser() current: User,
  ) {
    // Changing another account's email would let a password reset take it over.
    if (id !== current.id) throw new ForbiddenException();

    return this.usersService.update(id, updateUserDto);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id") id: string, @CurrentUser() current: User) {
    if (id !== current.id) throw new ForbiddenException();

    return this.usersService.remove(id);
  }
}
