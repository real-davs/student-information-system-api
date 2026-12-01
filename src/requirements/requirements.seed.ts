import { ConflictException } from '@nestjs/common';
import type { CreateRequirementInput, RequirementsRepository } from './requirements.repository.js';

/** The sample catalog, until the registrar supplies the real one. */
export const sampleRequirements: CreateRequirementInput[] = [
  { code: 'FORM_137', name: 'Form 137 (permanent record)' },
  { code: 'BIRTH_CERT', name: 'PSA birth certificate' },
  { code: 'MEDICAL', name: 'Medical record' },
  { code: 'ID_PHOTO', name: '2x2 ID photo' },
];

/**
 * Creates the sample requirements through the repository, so each has its
 * `created` audit entry. Safe to run twice: a code that already exists, even
 * soft-deleted, is skipped. Returns the codes it created.
 */
export const seedRequirements = async (repository: RequirementsRepository): Promise<string[]> => {
  const results = await Promise.all(
    sampleRequirements.map(async (input) => {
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
