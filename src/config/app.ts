import { registerAs } from '@nestjs/config';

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
