import z from 'zod';

export const requirementUpload = z
  .object({
    id: z.uuid(),
    studentRequirementId: z.uuid(),
    originalName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.uint32(),
    uploadedBy: z.uuid(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'RequirementUpload' });

export type RequirementUpload = z.infer<typeof requirementUpload>;
