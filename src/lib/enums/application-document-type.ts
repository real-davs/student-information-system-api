import z from "zod";

export const applicationDocumentType = {
  Identification: "identification",
  Transcript: "transcript",
  Photo: "photo",
  Other: "other",
} as const;

const ApplicationDocumentTypeEnum = z.enum(applicationDocumentType);

export type ApplicationDocumentTypeEnum = z.infer<
  typeof ApplicationDocumentTypeEnum
>;
