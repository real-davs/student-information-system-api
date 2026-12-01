import type { StoredUpload } from '@nestjs/storage';
import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import { extname } from 'node:path';
import type { DownloadLink } from '../files/download-link.js';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateDepartmentDto } from './dto/create-department.dto.js';
import type { UpdateDepartmentDto } from './dto/update-department.dto.js';
import type { Department } from './entities/department.entity.js';
import { StoredFiles } from '../files/stored-files.service.js';
import { departmentsList } from './departments.list.js';
import { DepartmentsRepository } from './departments.repository.js';

const found = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new NotFoundException('Department not found');
  return value;
};

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly departmentsRepository: DepartmentsRepository,
    private readonly context: AuthenticationContext<User>,
    private readonly files: StoredFiles,
  ) {}

  create(createDepartmentDto: CreateDepartmentDto): Promise<Department> {
    return this.departmentsRepository.create(createDepartmentDto);
  }

  findAll(query: ListQuery): Promise<Page<Department>> {
    return this.departmentsRepository.findAll(
      departmentsList.window(query, this.context.requireUser()),
    );
  }

  async findOne(id: string): Promise<Department> {
    return found(await this.departmentsRepository.findById(id)).record;
  }

  async update(id: string, updateDepartmentDto: UpdateDepartmentDto): Promise<Department> {
    return found(await this.departmentsRepository.update({ id, ...updateDepartmentDto }));
  }

  async remove(id: string): Promise<void> {
    if (!(await this.departmentsRepository.delete(id))) {
      throw new NotFoundException('Department not found');
    }
  }

  async restore(id: string): Promise<Department> {
    return found(await this.departmentsRepository.restore(id));
  }

  /** The logo goes too, once the delete has committed. */
  async forceDelete(id: string): Promise<void> {
    const { logoKey } = found(await this.departmentsRepository.forceDelete(id));

    if (logoKey !== null) await this.files.remove(logoKey);
  }

  async activate(id: string): Promise<Department> {
    return found(await this.departmentsRepository.activate(id));
  }

  async deactivate(id: string): Promise<Department> {
    return found(await this.departmentsRepository.deactivate(id));
  }

  /** Replaces the logo, then deletes the old file once the change has committed. */
  async replaceLogo(id: string, file: StoredUpload): Promise<Department> {
    let replaced;
    try {
      // The upload is stored before this runs, and nothing else removes it when
      // the request is refused.
      replaced = found(await this.departmentsRepository.replaceLogo(id, file.key));
    } catch (error) {
      await this.files.remove(file.key);
      throw error;
    }

    if (replaced.oldLogoKey !== null) await this.files.remove(replaced.oldLogoKey);

    return replaced.record;
  }

  /** A short-lived link to the logo; 404 when there's none. */
  async logo(id: string): Promise<DownloadLink> {
    const { record, logoKey } = found(await this.departmentsRepository.findById(id));
    if (logoKey === null) throw new NotFoundException('The department has no logo');

    return this.files.downloadLink(logoKey, `${record.code}-logo${extname(logoKey)}`);
  }
}
