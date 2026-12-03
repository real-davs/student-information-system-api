import type { loadOverrides } from '../../database/schemas/enrollments/load-override.js';
import type { LoadOverride } from './entities/load-override.entity.js';

/** The response shape. The related records are added only when loaded. */
export const toLoadOverride = (
  { id, studentId, termId, unitLimit, reason, approvedBy }: typeof loadOverrides.$inferSelect,
  related: Pick<LoadOverride, 'student' | 'term'> = {},
): LoadOverride => ({ id, studentId, termId, unitLimit, reason, approvedBy, ...related });
