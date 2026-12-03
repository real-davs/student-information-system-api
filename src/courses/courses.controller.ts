import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { ListQuery } from '../lib/list-query.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { CoursePolicy } from './course.policy.js';
import { coursesList } from './courses.list.js';
import { CoursesService } from './courses.service.js';
import { type CreateCourseDto, createCourseSchema } from './dto/create-course.dto.js';
import { type UpdateCourseDto, updateCourseSchema } from './dto/update-course.dto.js';
import { course } from './entities/course.entity.js';

@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @ApiCreatedResponse({ standardSchema: course })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Post()
  @Can(CoursePolicy, 'create')
  create(@Body({ schema: createCourseSchema }) createCourseDto: CreateCourseDto) {
    return this.coursesService.create(createCourseDto);
  }

  /** Applicants get active courses only. */
  @ApiOkResponse({ standardSchema: paginated(course) })
  @ApiValidationError()
  @Get()
  @Can(CoursePolicy, 'view')
  findAll(@Query({ schema: coursesList.schema }) query: ListQuery) {
    return this.coursesService.findAll(query);
  }

  @ApiOkResponse({ standardSchema: course })
  @Get(':id')
  @Can(CoursePolicy, 'view')
  findOne(@Param('id') id: string) {
    return this.coursesService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: course })
  @ApiValidationError()
  @ApiRuleViolations(ruleCode.RecordDeactivated)
  @ApiConflict()
  @Patch(':id')
  @Can(CoursePolicy, 'update')
  update(
    @Param('id') id: string,
    @Body({ schema: updateCourseSchema }) updateCourseDto: UpdateCourseDto,
  ) {
    return this.coursesService.update(id, updateCourseDto);
  }

  @ApiOkResponse()
  @Delete(':id')
  @Can(CoursePolicy, 'delete')
  remove(@Param('id') id: string) {
    return this.coursesService.remove(id);
  }

  @ApiOkResponse({ standardSchema: course })
  @Post(':id/restore')
  @HttpCode(200)
  @Can(CoursePolicy, 'restore')
  restore(@Param('id') id: string) {
    return this.coursesService.restore(id);
  }

  @ApiOkResponse()
  @ApiRuleViolations(ruleCode.RecordNotDeleted)
  @ApiConflict()
  @Delete(':id/force')
  @Can(CoursePolicy, 'forceDelete')
  forceDelete(@Param('id') id: string) {
    return this.coursesService.forceDelete(id);
  }

  @ApiOkResponse({ standardSchema: course })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(CoursePolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.coursesService.activate(id);
  }

  @ApiOkResponse({ standardSchema: course })
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(CoursePolicy, 'deactivate')
  deactivate(@Param('id') id: string) {
    return this.coursesService.deactivate(id);
  }
}
