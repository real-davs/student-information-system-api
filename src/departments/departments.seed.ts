import { ConflictException } from '@nestjs/common';
import type { CreateDepartmentInput, DepartmentsRepository } from './departments.repository.js';

/** Placeholders until the registrar supplies the real list. */
export const placeholderDepartments: CreateDepartmentInput[] = [
  { code: 'DIT', name: 'Department of Information Technology' },
  { code: 'DOM', name: 'Department of Management' },
  { code: 'TED', name: 'Teacher Education Department' },
  { code: 'DAS', name: 'Department of Arts and Sciences' },
];

/**
 * Creates the placeholder departments through the repository, so each has its
 * `created` audit entry. Safe to run twice: a code or name that already exists,
 * even soft-deleted, is skipped. Returns the codes it created.
 */
export const seedDepartments = async (repository: DepartmentsRepository): Promise<string[]> => {
  const results = await Promise.all(
    placeholderDepartments.map(async (input) => {
      try {
        return (await repository.create(input)).code;
      } catch (error) {
        if (error instanceof ConflictException) return null;
        throw error;
      }
    }),
  );

  return results.filter((code) => code !== null);
};
