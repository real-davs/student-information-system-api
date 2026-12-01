import z from 'zod';

/** What a draft's create and update bodies share. */
export const applicationFields = {
  courseId: z.uuid(),
  intakeSchoolYear: z.int().min(2000).max(2100),
  /** For saving a draft and resuming it later. */
  lastCompletedStep: z.int().min(0).max(255),
  // Refused rather than dropped, so no one believes consent was recorded here.
  consent: z.never({ error: 'Consent is given when submitting.' }).optional(),
};
