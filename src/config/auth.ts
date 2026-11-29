import { registerAs } from '@nestjs/config';
import z from 'zod';

export default registerAs('auth', () => ({
  /** How long a reset or welcome link works. A day, so a new account's link survives a weekend inbox. */
  passwordLinkMinutes: z.coerce
    .number()
    .int()
    .positive()
    .parse(process.env['AUTH_PASSWORD_LINK_MINUTES'] ?? 1440),
}));

/** "24 hours" or "90 minutes", for the emails that carry the link. */
export const describeMinutes = (minutes: number): string =>
  minutes % 60 === 0
    ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}`
    : `${minutes} minute${minutes === 1 ? '' : 's'}`;
