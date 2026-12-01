import type { departments } from '../database/schemas/catalog/department.js';
import type { Department, DepartmentHead } from './entities/department.entity.js';

type Row = typeof departments.$inferSelect;

/** The response shape. `head` is added only when the caller asked for it. */
export const toDepartment = (
  { id, code, name, headUserId, officeLocation, logoPath, deactivatedAt, deletedAt }: Row,
  head?: DepartmentHead | null,
): Department => ({
  id,
  code,
  name,
  headUserId,
  officeLocation,
  hasLogo: logoPath !== null,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
  ...(head !== undefined && { head }),
});

/** A left join gives a null id when there's no head. */
export const headOf = (
  head: { id: string | null; name: string | null } | null,
): DepartmentHead | null =>
  head?.id && head.name !== null ? { id: head.id, name: head.name } : null;
