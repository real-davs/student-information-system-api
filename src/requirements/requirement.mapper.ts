import type { requirements } from '../database/schemas/catalog/requirement.js';
import type { Requirement } from './entities/requirement.entity.js';

type Row = typeof requirements.$inferSelect;

export const toRequirement = ({
  id,
  code,
  name,
  description,
  isRequired,
  deactivatedAt,
  deletedAt,
}: Row): Requirement => ({
  id,
  code,
  name,
  description,
  isRequired,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});
