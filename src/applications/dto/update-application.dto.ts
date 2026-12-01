import z from 'zod';
import { applicationFields } from './application-fields.js';

export const updateApplicationSchema = z.object(applicationFields).partial();

export type UpdateApplicationDto = z.infer<typeof updateApplicationSchema>;
