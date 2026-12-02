import { registerAs } from '@nestjs/config';
import { validateCronExpression } from 'cron';

const readReminderCron = (): string => {
  const expression = process.env['REQUIREMENT_REMINDER_CRON'] || '0 8 * * 1';
  if (!validateCronExpression(expression).valid) {
    throw new Error(
      `REQUIREMENT_REMINDER_CRON must be a cron expression such as "0 8 * * 1", not "${expression}".`,
    );
  }
  return expression;
};

export default registerAs('enrollment', () => ({
  /** When students are emailed about missing requirements, in the app's time zone. */
  requirementReminderCron: readReminderCron(),
}));
