import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, countDistinct, eq, inArray, min, sql } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import type { AdmissionsSummary } from './entities/admissions-summary.entity.js';
import { applicationDocuments } from '../database/schemas/applications/application-document.js';
import { applications } from '../database/schemas/applications/application.js';
import { applicationDocumentStatus } from '../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../lib/enums/application-document-type.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { notDeleted } from '../lib/lifecycle.js';
import { defined } from '../lib/utils.js';

type WeeksInput = { weeks: number; timezone: string; now: Date };

/** A count for every one of `keys`, 0 for those without a row. */
const fill = <K extends string>(
  keys: Record<string, K>,
  rows: { key: K; total: number }[],
): Record<K, number> => {
  const totals = new Map(rows.map(({ key, total }) => [key, total]));
  // Object.fromEntries() widens the keys, which are exactly K.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Object.fromEntries(
    Object.values(keys).map((key) => [key, totals.get(key) ?? 0]),
  ) as Record<K, number>;
};

@Injectable()
export class AdmissionsSummaryRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async statusCounts(): Promise<AdmissionsSummary['statusCounts']> {
    const rows = await this.database
      .select({ key: applications.status, total: count() })
      .from(applications)
      .where(notDeleted(applications))
      .groupBy(applications.status);

    return fill(applicationStatus, rows);
  }

  /** The last `weeks` full weeks, Monday to Sunday in `timezone`, oldest first. */
  async submissionsPerWeek({
    weeks,
    timezone,
    now,
  }: WeeksInput): Promise<AdmissionsSummary['submissionsPerWeek']> {
    // Mondays as local times, so a week with a clock change still starts at midnight.
    const thisWeek = sql`date_trunc('week', ${now.toISOString()}::timestamptz at time zone ${timezone})`;
    const series = this.database
      .select({
        start: sql<string>`generate_series(
          ${thisWeek} - ${weeks}::int * interval '1 week',
          ${thisWeek} - interval '1 week',
          interval '1 week'
        )`.as('start'),
      })
      .from(sql`(select 1) as one`)
      .as('weeks');

    return this.database
      .select({
        weekStart: sql<string>`to_char(${series.start}, 'YYYY-MM-DD')`,
        count: count(applications.id),
      })
      .from(series)
      .leftJoin(
        applications,
        and(
          notDeleted(applications),
          sql`${applications.submittedAt} >= ${series.start} at time zone ${timezone}`,
          sql`${applications.submittedAt} < (${series.start} + interval '1 week') at time zone ${timezone}`,
        ),
      )
      .groupBy(series.start)
      .orderBy(series.start);
  }

  /** Pending documents on the applications whose documents are up for review. */
  async documentBacklog(): Promise<AdmissionsSummary['documentBacklog']> {
    const ofApplication = eq(applicationDocuments.applicationId, applications.id);
    const pending = and(
      eq(applicationDocuments.status, applicationDocumentStatus.Pending),
      notDeleted(applicationDocuments),
      notDeleted(applications),
      inArray(applications.status, [
        applicationStatus.Submitted,
        applicationStatus.UnderReview,
        // Applicants can still replace a rejected document.
        applicationStatus.Waitlisted,
      ]),
    );

    const [totals, types] = await Promise.all([
      this.database
        .select({
          pendingTotal: count(),
          applications: countDistinct(applications.id),
          oldest: min(applicationDocuments.uploadedAt),
        })
        .from(applicationDocuments)
        .innerJoin(applications, ofApplication)
        .where(pending),
      this.database
        .select({ key: applicationDocuments.type, total: count() })
        .from(applicationDocuments)
        .innerJoin(applications, ofApplication)
        .where(pending)
        .groupBy(applicationDocuments.type),
    ]);
    const { oldest, ...counts } = defined(totals[0]);

    return {
      ...counts,
      oldestPendingSince: oldest?.toISOString() ?? null,
      byType: fill(applicationDocumentType, types),
    };
  }
}
