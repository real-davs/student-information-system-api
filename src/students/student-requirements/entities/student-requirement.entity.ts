import z from 'zod';
import { studentRequirementStatus } from '../../../lib/enums/student-requirement-status.js';
import { requirement } from '../../../requirements/entities/requirement.entity.js';
import { requirementReview } from './requirement-review.entity.js';
import { requirementUpload } from './requirement-upload.entity.js';

export const studentRequirement = z
  .object({
    id: z.uuid(),
    studentId: z.uuid(),
    requirementId: z.uuid(),
    /** Follows the latest upload or review. */
    status: z.enum(studentRequirementStatus),
    /** The catalog item, even when it has since been deactivated or deleted. */
    requirement,
    latestUpload: requirementUpload.nullable(),
    latestReview: requirementReview.nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'StudentRequirement' });

export type StudentRequirement = z.infer<typeof studentRequirement>;
