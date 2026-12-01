import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateCourseDto } from './dto/create-course.dto.js';
import type { UpdateCourseDto } from './dto/update-course.dto.js';
import type { Course } from './entities/course.entity.js';
import { can } from '../lib/permissions.js';
import { found } from '../lib/utils.js';
import { coursesList } from './courses.list.js';
import { type CourseVisibility, CoursesRepository } from './courses.repository.js';

const NOT_FOUND = 'Course not found';

@Injectable()
export class CoursesService {
  constructor(
    private readonly coursesRepository: CoursesRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  /** Without `courses.view` (applicants), only active courses exist. */
  private visibility(user: User): CourseVisibility {
    return { activeOnly: !can(user, 'courses.view') };
  }

  create(createCourseDto: CreateCourseDto): Promise<Course> {
    return this.coursesRepository.create(createCourseDto);
  }

  findAll(query: ListQuery): Promise<Page<Course>> {
    const user = this.context.requireUser();

    return this.coursesRepository.findAll(coursesList.window(query, user), this.visibility(user));
  }

  async findOne(id: string): Promise<Course> {
    const user = this.context.requireUser();

    return found(await this.coursesRepository.findById(id, this.visibility(user)), NOT_FOUND);
  }

  async update(id: string, updateCourseDto: UpdateCourseDto): Promise<Course> {
    return found(await this.coursesRepository.update({ id, ...updateCourseDto }), NOT_FOUND);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.coursesRepository.delete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async restore(id: string): Promise<Course> {
    return found(await this.coursesRepository.restore(id), NOT_FOUND);
  }

  async forceDelete(id: string): Promise<void> {
    if (!(await this.coursesRepository.forceDelete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async activate(id: string): Promise<Course> {
    return found(await this.coursesRepository.activate(id), NOT_FOUND);
  }

  async deactivate(id: string): Promise<Course> {
    return found(await this.coursesRepository.deactivate(id), NOT_FOUND);
  }
}
