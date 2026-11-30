import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { DrizzleModule } from '@nestjs/drizzle';
import { FileMailTransport, FileTemplateEngine, MailModule } from '@nestjs/mail';
import { StorageModule } from '@nestjs/storage';
import { minutes, normalizeIp, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ApplicantsModule } from './applicants/applicants.module.js';
import { ApplicationDocumentsModule } from './applications/application-documents/application-documents.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuditLogModule } from './audit-log/audit-log.module.js';
import { accountEmail } from './auth/account-email.js';
import { AuthModule } from './auth/auth.module.js';
import apiConfig from './config/api.js';
import appConfig from './config/app.js';
import authConfig from './config/auth.js';
import databaseConfig from './config/database.js';
import storageConfig from './config/storage.js';
import { FilesModule } from './files/files.module.js';
import { createStorageOptions } from './files/storage.config.js';
import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, apiConfig, databaseConfig, storageConfig, authConfig],
      cache: true,
    }),
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createStorageOptions,
    }),
    ThrottlerModule.forRoot([
      // Per IP address, on every route: 100 requests a minute.
      { name: 'default', ttl: minutes(1), limit: 100 },
      // Per email and IP address, wherever the request body names an account.
      {
        name: 'account',
        ttl: minutes(15),
        limit: 5,
        skipIf: (context) => !accountEmail(context.switchToHttp().getRequest()),
        getTracker: (req) => `${accountEmail(req)}|${normalizeIp(String(req['ip']))}`,
      },
    ]),
    MailModule.forRoot({
      // Development: every mail becomes an .eml file in var/mail instead of leaving the machine
      transport: new FileMailTransport({ directory: 'var/mail' }),
      // Mail bodies are HTML files in mail/templates, wrapped in mail/templates/layout.html
      templates: new FileTemplateEngine({
        dir: join(import.meta.dirname, 'mail/templates'),
        layout: 'layout',
        // Development reads the files for every mail, so edits show up without a restart
        cache: process.env['NODE_ENV'] === 'production',
      }),
      from: 'Student Information System <student.information.system@example.com>',
    }),
    AuthenticationModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const appUrl = config.getOrThrow<string>('app.url');

        return {
          session: {
            absoluteTtl: '8h', // Signed out after 8 hours.
            idleTtl: '30m', // Signed out after 30 minutes.
          },
          // The pages the emailed links open
          emailVerification: { url: new URL('/verify-email', appUrl).href },
          passwordReset: {
            url: new URL('/reset-password', appUrl).href,
            ttl: `${config.getOrThrow<number>('auth.passwordLinkMinutes')}m`,
          },
        };
      },
    }),
    // After AuthenticationModule: its guard sets the user this one checks.
    // It denies every route that declares no check.
    AuthorizationModule.forRoot(),
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const path = config.getOrThrow<string>('database.path');
        // SQLite creates the file, but not the folder it goes in.
        mkdirSync(dirname(path), { recursive: true });

        // Wait up to 5 seconds for a locked database instead of failing at once.
        return { drizzle, connection: { path, timeout: 5000 } };
      },
    }),
    AuditLogModule,
    HealthModule,
    FilesModule,
    UsersModule,
    AuthModule,
    ApplicantsModule,
    ApplicationsModule,
    ApplicationDocumentsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
