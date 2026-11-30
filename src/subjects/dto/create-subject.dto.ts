import z from 'zod';
import { NO_UNITS_MESSAGE, unitsSchema } from '../units.js';

/** The fields, without the cross-field check, so the update can be partial. */
export const subjectFields = z.object({
  departmentId: z.uuid().nullish().describe('Leave out or null for a shared subject.'),
  code: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1).max(255),
  lectureUnits: unitsSchema,
  laboratoryUnits: unitsSchema,
  countsTowardLoad: z.boolean().optional(),
});

export const createSubjectSchema = subjectFields.refine(
  ({ lectureUnits, laboratoryUnits }) => lectureUnits + laboratoryUnits > 0,
  { message: NO_UNITS_MESSAGE, path: ['laboratoryUnits'] },
);

export type CreateSubjectDto = z.infer<typeof createSubjectSchema>;
