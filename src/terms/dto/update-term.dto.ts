import z from 'zod';
import { termFields } from './create-term.dto.js';

// The dates are checked against the stored ones by the repository.
export const updateTermSchema = termFields.partial();

export type UpdateTermDto = z.infer<typeof updateTermSchema>;
