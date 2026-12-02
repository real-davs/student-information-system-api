import z from 'zod';
import { applicationDocumentType } from '../../lib/enums/application-document-type.js';
import { applicationStatus } from '../../lib/enums/application-status.js';

const count = z.int().min(0);

export const admissionsSummary = z
  .object({
    statusCounts: z.record(z.enum(applicationStatus), count),
    submissionsPerWeek: z
      .array(
        z.object({
          weekStart: z.iso.date().describe("A Monday in the school's time zone."),
          count,
        }),
      )
      .describe('Full weeks only, oldest first.'),
    documentBacklog: z
      .object({
        pendingTotal: count,
        applications: count,
        oldestPendingSince: z.iso.datetime().nullable().describe('Null when nothing is pending.'),
        byType: z.record(z.enum(applicationDocumentType), count),
      })
      .describe('Pending documents on submitted, under-review and waitlisted applications.'),
  })
  .meta({ id: 'AdmissionsSummary' });

export type AdmissionsSummary = z.infer<typeof admissionsSummary>;
