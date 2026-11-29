import z from 'zod';
import { civilStatus } from '../../lib/enums/civil-status.js';
import { gender } from '../../lib/enums/gender.js';

export const applicant = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    firstName: z.string(),
    middleName: z.string().nullable(),
    lastName: z.string(),
    suffix: z.string().nullable(),
    gender: z.enum(gender),
    birthDate: z.iso.date(),
    civilStatus: z.enum(civilStatus),
    email: z.email(),
    contactNumber: z.string(),
  })
  .meta({ id: 'Applicant' });

export type Applicant = z.infer<typeof applicant>;
