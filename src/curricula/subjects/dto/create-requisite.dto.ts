import z from 'zod';
import { RequisiteTypeEnum } from '../../../lib/enums/requisite-type.js';

export const createRequisiteSchema = z.object({
  /** Another curriculum subject (not a subject) in the same curriculum. */
  requisiteId: z.uuid(),
  type: RequisiteTypeEnum,
});

export type CreateRequisiteDto = z.infer<typeof createRequisiteSchema>;
