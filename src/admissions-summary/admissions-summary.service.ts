import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AdmissionsSummaryQueryDto } from './dto/admissions-summary-query.dto.js';
import type { AdmissionsSummary } from './entities/admissions-summary.entity.js';
import { AdmissionsSummaryRepository } from './admissions-summary.repository.js';

@Injectable()
export class AdmissionsSummaryService {
  private readonly timezone: string;

  constructor(
    private readonly admissionsSummaryRepository: AdmissionsSummaryRepository,
    config: ConfigService,
  ) {
    this.timezone = config.getOrThrow<string>('app.timezone');
  }

  async find({ weeks }: AdmissionsSummaryQueryDto): Promise<AdmissionsSummary> {
    const [statusCounts, submissionsPerWeek, documentBacklog] = await Promise.all([
      this.admissionsSummaryRepository.statusCounts(),
      this.admissionsSummaryRepository.submissionsPerWeek({
        weeks,
        timezone: this.timezone,
        now: new Date(),
      }),
      this.admissionsSummaryRepository.documentBacklog(),
    ]);

    return { statusCounts, submissionsPerWeek, documentBacklog };
  }
}
