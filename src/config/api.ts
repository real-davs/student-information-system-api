import { registerAs } from '@nestjs/config';

/**
 * Express `trust proxy`: the comma-separated addresses, subnets or names (`loopback`)
 * of the servers allowed to set X-Forwarded-For, such as the admission portal's server.
 * Off when empty. `true` is refused: trusting every caller would let anyone fake their
 * IP address and get past the rate limits.
 */
export function parseTrustProxy(value: string | undefined): string | false {
  const trusted = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (trusted.some((entry) => ['true', 'false', '*'].includes(entry) || /^\d+$/.test(entry))) {
    throw new Error(
      'TRUST_PROXY lists the trusted proxies by address, subnet or name, such as 10.0.0.5 or loopback.',
    );
  }

  return trusted.length > 0 ? trusted.join(', ') : false;
}

export default registerAs('api', () => ({
  prefix: process.env['API_PREFIX'] ?? 'api',
  version: process.env['API_VERSION'] ?? '1',
  trustProxy: parseTrustProxy(process.env['TRUST_PROXY']),
}));
