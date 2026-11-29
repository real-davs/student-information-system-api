import {
  type INestApplication,
  StandardSchemaValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validationException } from './lib/validation-errors.js';

/**
 * Applies the global route prefix and URI versioning from the `api` config.
 * Shared by `main.ts` and the e2e tests so they can't drift apart.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  app.setGlobalPrefix(config.getOrThrow<string>('api.prefix'));
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: config.getOrThrow<string>('api.version'),
  });

  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: validationException,
    }),
  );
}
