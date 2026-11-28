import z from "zod";
import { applicationDocument } from "../entities/application-document.entity.js";

export const updateApplicationDocumentSchema = applicationDocument.pick({
  type: true,
  remarks: true,
});

export type UpdateApplicationDocumentDto = z.infer<
  typeof updateApplicationDocumentSchema
>;
