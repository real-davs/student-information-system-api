import { AuthorizationService } from '@nestjs/authorization';
import { Injectable } from '@nestjs/common';
import type { User } from '../../users/entities/user.entity.js';
import type { SaveGradesDto } from './dto/save-grades.dto.js';
import type { UnlockGradesDto } from './dto/unlock-grades.dto.js';
import type { SectionGrades } from './entities/section-grades.entity.js';
import { found } from '../../lib/utils.js';
import { GradePolicy } from './grade.policy.js';
import { SectionGradesRepository } from './section-grades.repository.js';

const NOT_FOUND = 'Section not found';

@Injectable()
export class SectionGradesService {
  constructor(
    private readonly sectionGradesRepository: SectionGradesRepository,
    private readonly authorization: AuthorizationService,
  ) {}

  async findOne(sectionId: string, caller: User): Promise<SectionGrades> {
    await this.authorize('readSection', sectionId, caller);
    return found(await this.sectionGradesRepository.findBySection(sectionId), NOT_FOUND);
  }

  async save(sectionId: string, { grades }: SaveGradesDto, caller: User): Promise<SectionGrades> {
    await this.authorize('writeSection', sectionId, caller);
    return found(await this.sectionGradesRepository.save(sectionId, grades, caller.id), NOT_FOUND);
  }

  async submit(sectionId: string, caller: User): Promise<SectionGrades> {
    await this.authorize('submitSection', sectionId, caller);
    return found(await this.sectionGradesRepository.submit(sectionId, caller.id), NOT_FOUND);
  }

  /** Any section: only the route's policy guards it. */
  async unlock(sectionId: string, { reason }: UnlockGradesDto): Promise<SectionGrades> {
    return found(await this.sectionGradesRepository.unlock(sectionId, reason), NOT_FOUND);
  }

  private async authorize(
    ability: 'readSection' | 'writeSection' | 'submitSection',
    sectionId: string,
    caller: User,
  ): Promise<void> {
    const access = found(
      await this.sectionGradesRepository.findAccess(sectionId, caller.id),
      NOT_FOUND,
    );
    await this.authorization.authorize(GradePolicy, ability, caller, access);
  }
}
