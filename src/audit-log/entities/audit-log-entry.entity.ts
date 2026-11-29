import z from 'zod';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';

const values = z.record(z.string(), z.unknown());

export const auditLogEntry = z
  .object({
    id: z.int(),
    event: z.enum(auditEvent),
    description: z.string(),
    subjectType: z.enum(auditSubjectType),
    subjectId: z.string(),
    causerId: z
      .string()
      .nullable()
      .describe('Null for scripts, scheduled jobs and anonymous requests.'),
    changes: z
      .object({ old: values.optional(), attributes: values.optional() })
      .describe(
        'The changed columns before (`old`) and after (`attributes`). A create has only `attributes`, a delete only `old`.',
      ),
    properties: values.nullable(),
    createdAt: z.iso.datetime(),
    causer: z
      .object({ id: z.string(), name: z.string() })
      .nullable()
      .optional()
      .describe('With `include=causer`. Null once the user is deleted.'),
  })
  .meta({ id: 'AuditLogEntry' });

export type AuditLogEntry = z.infer<typeof auditLogEntry>;
