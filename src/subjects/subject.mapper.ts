import type { subjects } from '../database/schemas/catalog/subject.js';
import type { Subject } from './entities/subject.entity.js';

type Row = typeof subjects.$inferSelect;

export const toSubject = ({
  id,
  departmentId,
  code,
  title,
  lectureUnits,
  laboratoryUnits,
  units,
  countsTowardLoad,
  deactivatedAt,
  deletedAt,
}: Row): Subject => ({
  id,
  departmentId,
  code,
  title,
  lectureUnits,
  laboratoryUnits,
  units,
  countsTowardLoad,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});
