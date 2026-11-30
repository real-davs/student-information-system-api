import type { NestExpressApplication } from '@nestjs/platform-express';
import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RejectNullCharactersPipe } from './lib/reject-null-characters.pipe.js';
import { validationException } from './lib/validation-errors.js';

/**
 * Applies `trust proxy`, the global route prefix and URI versioning from the `api` config.
 * Shared by `main.ts` and the e2e tests so they can't drift apart.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  // Only the servers TRUST_PROXY names may set the client IP (X-Forwarded-For) that the
  // per-IP rate limits count. Without it, req.ip is the connecting address.
  const trustProxy = config.getOrThrow<string | false>('api.trustProxy');
  if (trustProxy) app.set('trust proxy', trustProxy);

  app.setGlobalPrefix(config.getOrThrow<string>('api.prefix'));
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: config.getOrThrow<string>('api.version'),
  });

  app.useGlobalPipes(
    new RejectNullCharactersPipe(),
    new StandardSchemaValidationPipe({
      exceptionFactory: validationException,
    }),
  );
}
