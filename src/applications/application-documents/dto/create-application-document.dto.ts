import z from "zod";
import { applicationDocument } from "../entities/application-document.entity.js";

export const createApplicationDocumentSchema = applicationDocument.pick({
  //   applicationId: true,
  type: true,
  remarks: true,
});

export type CreateApplicationDocumentDto = z.infer<
  typeof createApplicationDocumentSchema
>;
