// Usage: pnpm build && pnpm database:seed
// Placeholder catalog data, safe to run twice. T28 adds the rest of the seed data here.
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DepartmentsRepository } from '../departments/departments.repository.js';
import { seedDepartments } from '../departments/departments.seed.js';
import { RequirementsRepository } from '../requirements/requirements.repository.js';
import { seedRequirements } from '../requirements/requirements.seed.js';

const report = (label: string, created: string[]) =>
  console.log(
    created.length
      ? `Created ${label}: ${created.join(', ')}.`
      : `The ${label} were already seeded.`,
  );

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
try {
  report('departments', await seedDepartments(app.get(DepartmentsRepository)));
  report('requirements', await seedRequirements(app.get(RequirementsRepository)));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app.close();
}
