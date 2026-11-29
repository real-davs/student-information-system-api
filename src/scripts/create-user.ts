// Usage: pnpm build && pnpm users:create <email> <role> --first-name … --last-name … [--middle-name …] [--suffix …]
// Creates a staff account and emails it a welcome link to set its password.
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { AppModule } from '../app.module.js';
import { role } from '../lib/enums/role.js';
import { createUserSchema } from '../users/dto/create-user.dto.js';
import { UsersService } from '../users/users.service.js';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const usage = `Usage: pnpm users:create <email> <${Object.values(role).join('|')}> --first-name … --last-name … [--middle-name …] [--suffix …]`;

let input;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'first-name': { type: 'string' },
      'middle-name': { type: 'string' },
      'last-name': { type: 'string' },
      suffix: { type: 'string' },
    },
  });
  const [email, granted, ...extra] = positionals;
  if (extra.length > 0) throw new Error(`Unexpected: ${extra.join(' ')}`);

  input = createUserSchema.parse({
    email,
    roles: [granted],
    firstName: values['first-name'],
    middleName: values['middle-name'],
    lastName: values['last-name'],
    suffix: values.suffix,
  });
} catch (error) {
  console.error(messageOf(error));
  console.error(usage);
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
try {
  const user = await app.get(UsersService).create(input);
  console.log(
    `Created ${user.name} <${user.email}> (${user.roles.join(', ')}). A welcome email with a set-password link is on its way.`,
  );
} catch (error) {
  console.error(messageOf(error));
  process.exitCode = 1;
} finally {
  // Waits for the welcome email: the reset module finishes requests in flight on shutdown.
  await app.close();
}
