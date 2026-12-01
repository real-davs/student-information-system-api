import z from 'zod';
import { applicationDocumentStatus } from '../../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../../lib/enums/application-document-type.js';

export const applicationDocument = z
  .object({
    id: z.uuid(),
    applicationId: z.uuid(),
    type: z.enum(applicationDocumentType),
    originalName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.uint32(),
    status: z.enum(applicationDocumentStatus),
    /** The verifier's, written for the applicant: what to fix in a rejected document. */
    remarks: z.string().max(1000).nullable(),
    verifiedBy: z.uuid().nullable(),
    verifiedAt: z.iso.datetime().nullable(),
    uploadedBy: z.uuid(),
    uploadedAt: z.iso.datetime(),
    deletedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'ApplicationDocument' });

export type ApplicationDocument = z.infer<typeof applicationDocument>;
