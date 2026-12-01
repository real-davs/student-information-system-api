import z from 'zod';

/** A prerequisite is passed before; a corequisite is taken in the same term or before. */
export const requisiteType = {
  Prerequisite: 'prerequisite',
  Corequisite: 'corequisite',
} as const;

export const RequisiteTypeEnum = z.enum(requisiteType);

export type RequisiteTypeEnum = z.infer<typeof RequisiteTypeEnum>;
