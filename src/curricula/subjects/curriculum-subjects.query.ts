import { and, asc, eq, getColumns, inArray, type SQL } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type {
  CurriculumRequisite,
  CurriculumSubject,
} from './entities/curriculum-subject.entity.js';
import { curriculumRequisites } from '../../database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../../database/schemas/catalog/curriculum-subject.js';
import { subjects } from '../../database/schemas/catalog/subject.js';
import { toSubject } from '../../subjects/subject.mapper.js';
import { toCurriculumSubject } from './curriculum-subject.mapper.js';

/**
 * Curriculum subjects with their subject and requisites, in curriculum order
 * (year, then term). The subject may since be deactivated or deleted: the
 * curriculum still lists it.
 */
export const loadCurriculumSubjects = async (
  database: Database | Transaction,
  where: SQL | undefined,
): Promise<CurriculumSubject[]> => {
  const rows = await database
    .select({ placement: getColumns(curriculumSubjects), subject: getColumns(subjects) })
    .from(curriculumSubjects)
    .innerJoin(subjects, eq(curriculumSubjects.subjectId, subjects.id))
    .where(where)
    .orderBy(
      asc(curriculumSubjects.yearLevel),
      asc(curriculumSubjects.term),
      asc(subjects.code),
      asc(curriculumSubjects.id),
    );
  if (rows.length === 0) return [];

  const links = await database
    .select()
    .from(curriculumRequisites)
    .where(
      inArray(
        curriculumRequisites.curriculumSubjectId,
        rows.map(({ placement }) => placement.id),
      ),
    )
    .orderBy(asc(curriculumRequisites.createdAt), asc(curriculumRequisites.id));

  const requisites = new Map<string, CurriculumRequisite[]>();
  for (const { curriculumSubjectId, requisiteId, type } of links) {
    requisites.set(curriculumSubjectId, [
      ...(requisites.get(curriculumSubjectId) ?? []),
      { requisiteId, type },
    ]);
  }

  return rows.map(({ placement, subject }) =>
    toCurriculumSubject(placement, toSubject(subject), requisites.get(placement.id) ?? []),
  );
};

/** Each curriculum's subjects, for a list page. */
export const curriculumSubjectsByCurriculum = async (
  database: Database | Transaction,
  curriculumIds: string[],
): Promise<Map<string, CurriculumSubject[]>> => {
  const byCurriculum = new Map<string, CurriculumSubject[]>(curriculumIds.map((id) => [id, []]));
  if (curriculumIds.length === 0) return byCurriculum;

  for (const placement of await loadCurriculumSubjects(
    database,
    inArray(curriculumSubjects.curriculumId, curriculumIds),
  )) {
    byCurriculum.get(placement.curriculumId)?.push(placement);
  }
  return byCurriculum;
};

export const inCurriculum = (curriculumId: string, id?: string): SQL | undefined =>
  and(
    eq(curriculumSubjects.curriculumId, curriculumId),
    id === undefined ? undefined : eq(curriculumSubjects.id, id),
  );

/** Whether a curriculum has any subjects, for propose (`curriculum-empty`). */
export const hasSubjects = async (tx: Transaction, curriculumId: string): Promise<boolean> => {
  const [row] = await tx
    .select({ id: curriculumSubjects.id })
    .from(curriculumSubjects)
    .where(eq(curriculumSubjects.curriculumId, curriculumId))
    .limit(1);
  return row !== undefined;
};
