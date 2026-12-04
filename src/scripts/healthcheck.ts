// The Docker HEALTHCHECK: exits 0 when the API answers on its health route.
// It reads the route settings the way src/config/api.ts does, without starting the app.
const prefix = (process.env['API_PREFIX'] ?? 'api').replace(/^\/+|\/+$/g, '');
const version = process.env['API_VERSION'] ?? '1';
const path = [prefix, `v${version}`, 'health'].filter(Boolean).join('/');

try {
  const response = await fetch(`http://127.0.0.1:${process.env['PORT'] ?? 3000}/${path}`, {
    signal: AbortSignal.timeout(4000),
  });
  process.exitCode = response.ok ? 0 : 1;
} catch {
  process.exitCode = 1;
}
