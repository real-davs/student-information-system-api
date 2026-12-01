import type { courses } from '../database/schemas/catalog/course.js';
import type { Course } from './entities/course.entity.js';

type Row = typeof courses.$inferSelect;

export const toCourse = ({
  id,
  departmentId,
  code,
  name,
  deactivatedAt,
  deletedAt,
}: Row): Course => ({
  id,
  departmentId,
  code,
  name,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});
