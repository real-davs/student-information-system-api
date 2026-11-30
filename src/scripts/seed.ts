// Usage: pnpm build && pnpm database:seed
// Placeholder catalog data, safe to run twice. T28 adds the rest of the seed data here.
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DepartmentsRepository } from '../departments/departments.repository.js';
import { seedDepartments } from '../departments/departments.seed.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
try {
  const departments = await seedDepartments(app.get(DepartmentsRepository));
  console.log(
    departments.length
      ? `Created departments: ${departments.join(', ')}.`
      : 'Departments were already seeded.',
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app.close();
}
