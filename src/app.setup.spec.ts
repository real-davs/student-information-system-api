import type { NestExpressApplication } from '@nestjs/platform-express';
import { StandardSchemaValidationPipe, UnprocessableEntityException, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import z from 'zod';
import { configureApp } from './app.setup.js';
import { RejectNullCharactersPipe } from './lib/reject-null-characters.pipe.js';
import { defined } from './lib/utils.js';

describe('configureApp', () => {
  const values: Record<string, string | false> = {
    'api.prefix': 'api',
    'api.version': '1',
    'api.trustProxy': false,
  };
  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (!(key in values)) throw new Error(`Missing config ${key}`);
      return values[key];
    }),
  };
  const app = {
    get: vi.fn(() => config),
    setGlobalPrefix: vi.fn(),
    enableVersioning: vi.fn(),
    useGlobalPipes: vi.fn<(...pipes: [RejectNullCharactersPipe, StandardSchemaValidationPipe]) => void>(),
    set: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    values['api.trustProxy'] = false;
  });

  it("trusts no proxy's X-Forwarded-For unless TRUST_PROXY names it", () => {
    configureApp(app as unknown as NestExpressApplication);
    expect(app.set).not.toHaveBeenCalled();

    values['api.trustProxy'] = '10.0.0.5, loopback';
    configureApp(app as unknown as NestExpressApplication);
    expect(app.set).toHaveBeenCalledWith('trust proxy', '10.0.0.5, loopback');
  });

  it('applies the prefix and URI versioning from the api config', () => {
    configureApp(app as unknown as NestExpressApplication);

    expect(app.get).toHaveBeenCalledWith(ConfigService);
    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api');
    expect(app.enableVersioning).toHaveBeenCalledWith({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    // NUL characters first: PostgreSQL can't store them, whatever the schema says.
    expect(app.useGlobalPipes).toHaveBeenCalledWith(
      expect.any(RejectNullCharactersPipe),
      expect.any(StandardSchemaValidationPipe),
    );
  });

  it('answers invalid input with a 422 that lists each error', async () => {
    configureApp(app as unknown as NestExpressApplication);
    const pipe = defined(app.useGlobalPipes.mock.calls[0])[1];
    const schema = z.object({
      address: z.object({ city: z.string('Required') }),
    });

    const error: unknown = await pipe
      .transform({ address: {} }, { type: 'body', schema })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error).toMatchObject({
      response: {
        message: 'Validation failed',
        errors: [{ path: 'address.city', message: 'Required' }],
      },
    });
  });

  it('fails when the api config is missing', () => {
    config.getOrThrow.mockImplementationOnce(() => {
      throw new Error('Missing config api.prefix');
    });

    expect(() => configureApp(app as unknown as NestExpressApplication)).toThrow('Missing config api.prefix');
    expect(app.setGlobalPrefix).not.toHaveBeenCalled();
  });
});
