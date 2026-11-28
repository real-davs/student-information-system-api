import z from "zod";

export const applicationDocumentStatus = {
  Pending: "pending",
  Verified: "verified",
  Rejected: "rejected",
} as const;

const ApplicationDocumentStatusEnum = z.enum(applicationDocumentStatus);

export type ApplicationDocumentStatusEnum = z.infer<
  typeof ApplicationDocumentStatusEnum
>;
