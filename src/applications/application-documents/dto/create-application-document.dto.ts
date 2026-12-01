import z from 'zod';
import { applicationDocument } from '../entities/application-document.entity.js';

/** The form fields next to the file. The application comes from the route. */
export const createApplicationDocumentSchema = applicationDocument.pick({ type: true });

export type CreateApplicationDocumentDto = z.infer<typeof createApplicationDocumentSchema>;
