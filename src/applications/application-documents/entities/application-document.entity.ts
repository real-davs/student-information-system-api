import z from "zod";
import { applicationDocumentType } from "../../../lib/enums/application-document-type.js";
import { applicationDocumentStatus } from "../../../lib/enums/application-document-status.js";

export const applicationDocument = z
  .object({
    id: z.uuid(),
    //   applicationId: z.uuid(),
    type: z.enum(applicationDocumentType),
    originalName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.uint32(),
    status: z.enum(applicationDocumentStatus),
    //   verifiedBy: z.uuid(),
    verifiedAt: z.iso.datetime().nullable(),
    remarks: z.string().max(1000).nullable(),
    //   uploadedBy: z.uuid(),
    uploadedAt: z.iso.datetime(),
  })
  .meta({ id: "ApplicationDocument" });

export type ApplicationDocument = z.infer<typeof applicationDocument>;
