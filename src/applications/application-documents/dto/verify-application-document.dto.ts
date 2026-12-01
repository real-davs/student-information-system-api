import z from 'zod';
import { applicationDocumentStatus } from '../../../lib/enums/application-document-status.js';

/** A rejection says what to fix, so it needs remarks. */
export const verifyApplicationDocumentSchema = z
  .object({
    status: z.enum([applicationDocumentStatus.Verified, applicationDocumentStatus.Rejected]),
    remarks: z.string().trim().min(1).max(1000).nullish(),
  })
  .refine((body) => body.status !== applicationDocumentStatus.Rejected || body.remarks, {
    path: ['remarks'],
    message: 'Say why the document is rejected',
  });

export type VerifyApplicationDocumentDto = z.infer<typeof verifyApplicationDocumentSchema>;
