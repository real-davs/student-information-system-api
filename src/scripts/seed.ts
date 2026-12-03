// Usage: pnpm build && pnpm database:seed [--admissions]
// Demo data for development, test and staging, safe to run twice. --admissions adds
// sample applications, with documents on the storage disk.
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { AppModule } from '../app.module.js';
import { seedDemoAdmissions } from './seed/demo-admissions.js';
import { seedDemoData } from './seed/demo-data.js';
import { requireDemoEnvironment } from './seed/demo-environment.js';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const report = (label: string, created: string[]) =>
  console.log(
    created.length
      ? `Created ${label}: ${created.join(', ')}.`
      : `The ${label} were already seeded.`,
  );

let admissions: boolean;
try {
  ({ admissions } = parseArgs({
    options: { admissions: { type: 'boolean', default: false } },
  }).values);
  requireDemoEnvironment(process.env['NODE_ENV']);
} catch (error) {
  console.error(messageOf(error));
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
try {
  for (const [label, created] of Object.entries(await seedDemoData(app))) report(label, created);
  if (admissions) report('demo applications', await seedDemoAdmissions(app));
} catch (error) {
  console.error(messageOf(error));
  process.exitCode = 1;
} finally {
  await app.close();
}
