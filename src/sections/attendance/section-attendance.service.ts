import { AuthorizationService } from '@nestjs/authorization';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import z from 'zod';
import type { User } from '../../users/entities/user.entity.js';
import type { RecordAttendanceDto } from './dto/record-attendance.dto.js';
import type { AttendanceDay, AttendanceSummary } from './entities/section-attendance.entity.js';
import { today } from '../../lib/calendar.js';
import { found } from '../../lib/utils.js';
import { AttendancePolicy } from './attendance.policy.js';
import { SectionAttendanceRepository } from './section-attendance.repository.js';

const NOT_FOUND = 'Section not found';

const dateSchema = z.iso.date();

/** An impossible date names no day. PostgreSQL has no year 0. */
const requireDate = (date: string): void => {
  if (!dateSchema.safeParse(date).success || date.startsWith('0000')) {
    throw new NotFoundException('No such date');
  }
};

@Injectable()
export class SectionAttendanceService {
  private readonly timezone: string;

  constructor(
    private readonly sectionAttendanceRepository: SectionAttendanceRepository,
    private readonly authorization: AuthorizationService,
    config: ConfigService,
  ) {
    this.timezone = config.getOrThrow<string>('app.timezone');
  }

  async summarize(sectionId: string, caller: User): Promise<AttendanceSummary> {
    await this.authorize('readSection', sectionId, caller);
    return found(await this.sectionAttendanceRepository.summarize(sectionId), NOT_FOUND);
  }

  async findDay(sectionId: string, date: string, caller: User): Promise<AttendanceDay> {
    requireDate(date);
    await this.authorize('readSection', sectionId, caller);
    return found(await this.sectionAttendanceRepository.findDay(sectionId, date), NOT_FOUND);
  }

  async record(
    sectionId: string,
    date: string,
    { records }: RecordAttendanceDto,
    caller: User,
  ): Promise<AttendanceDay> {
    requireDate(date);
    await this.authorize('recordSection', sectionId, caller);
    return found(
      await this.sectionAttendanceRepository.record(
        { sectionId, date, recordedBy: caller.id, today: today(this.timezone) },
        records,
      ),
      NOT_FOUND,
    );
  }

  private async authorize(
    ability: 'readSection' | 'recordSection',
    sectionId: string,
    caller: User,
  ): Promise<void> {
    const access = found(
      await this.sectionAttendanceRepository.findAccess(sectionId, caller.id),
      NOT_FOUND,
    );
    await this.authorization.authorize(AttendancePolicy, ability, caller, access);
  }
}
