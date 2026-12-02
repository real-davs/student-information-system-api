import { registerAs } from '@nestjs/config';

/**
 * An IANA name, such as `Asia/Manila`. Offsets such as `+08:00` are refused: PostgreSQL
 * reads their sign the other way round.
 */
const readTimezone = (): string => {
  const timezone = process.env['APP_TIMEZONE'] || 'UTC';
  try {
    if (/^[+-]/.test(timezone)) throw new RangeError('An offset, not a name');
    // Throws for a name it doesn't know.
    Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch (cause) {
    throw new Error(
      `APP_TIMEZONE must be a time zone name such as Asia/Manila, not "${timezone}".`,
      { cause },
    );
  }
  return timezone;
};

export default registerAs('app', () => {
  const authUrl = process.env['AUTH_URL'];
  if (!authUrl && process.env['NODE_ENV'] === 'production') {
    throw new Error('AUTH_URL is required in production: email links point at the auth app.');
  }

  const admissionPortalUrl = process.env['ADMISSION_PORTAL_URL'];
  if (!admissionPortalUrl && process.env['NODE_ENV'] === 'production') {
    throw new Error(
      'ADMISSION_PORTAL_URL is required in production: application status emails point at it.',
    );
  }

  return {
    name: process.env['APP_NAME'] ?? 'Student Information System API',
    /** This API's own address. Signed file links use it. */
    url: process.env['APP_URL'] ?? 'http://localhost:3000',
    /** The school's time zone, for calendar rules. Timestamps are stored and sent in UTC. */
    timezone: readTimezone(),
    /** The auth app shared by every portal: email links open its pages. */
    authUrl: authUrl || 'http://localhost:3001',
    /** The admission portal: application status emails open the application there. */
    admissionPortalUrl: admissionPortalUrl || 'http://localhost:3002',
    /**
     * The privacy notice students consent to. A student's consent counts only for
     * this version, so changing it asks every student again.
     */
    privacyNoticeVersion: process.env['PRIVACY_NOTICE_VERSION'] || '2026-1',
  };
});
