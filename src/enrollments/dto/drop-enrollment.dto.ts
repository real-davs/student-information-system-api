import z from 'zod';
import { createEnrollmentSchema } from './create-enrollment.dto.js';

export const dropEnrollmentSchema = createEnrollmentSchema.pick({ reason: true });

export type DropEnrollmentDto = z.infer<typeof dropEnrollmentSchema>;
