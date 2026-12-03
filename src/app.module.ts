import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { DrizzleModule } from '@nestjs/drizzle';
import { LocksModule } from '@nestjs/locks';
import { FileTemplateEngine, MailModule } from '@nestjs/mail';
import { ScheduleModule } from '@nestjs/schedule';
import { StorageModule } from '@nestjs/storage';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { join } from 'node:path';
import { AdmissionsSummaryModule } from './admissions-summary/admissions-summary.module.js';
import { ApplicantsModule } from './applicants/applicants.module.js';
import { ApplicationDocumentsModule } from './applications/application-documents/application-documents.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { DecisionsModule } from './applications/decisions/decisions.module.js';
import { EvaluationNotesModule } from './applications/evaluation-notes/evaluation-notes.module.js';
import { AuditLogModule } from './audit-log/audit-log.module.js';
import { accountEmail } from './auth/account-email.js';
import { AuthModule } from './auth/auth.module.js';
import apiConfig from './config/api.js';
import appConfig from './config/app.js';
import authConfig from './config/auth.js';
import databaseConfig from './config/database.js';
import enrollmentConfig from './config/enrollment.js';
import gradesConfig from './config/grades.js';
import mailConfig, { createMailTransport, type MailConfig } from './config/mail.js';
import storageConfig from './config/storage.js';
import { CoursesModule } from './courses/courses.module.js';
import { CurriculaModule } from './curricula/curricula.module.js';
import { DrizzleLockStore } from './database/drizzle-lock.store.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { EnrollmentsModule } from './enrollments/enrollments.module.js';
import { LoadOverridesModule } from './enrollments/load-overrides/load-overrides.module.js';
import { FilesModule } from './files/files.module.js';
import { createStorageOptions } from './files/storage.config.js';
import { HealthModule } from './health/health.module.js';
import { RequirementsModule } from './requirements/requirements.module.js';
import { ClassAnnouncementsModule } from './sections/announcements/class-announcements.module.js';
import { SectionAttendanceModule } from './sections/attendance/section-attendance.module.js';
import { SectionGradesModule } from './sections/grades/section-grades.module.js';
import { SectionsModule } from './sections/sections.module.js';
import { EnrollmentStatusModule } from './students/enrollment-status/enrollment-status.module.js';
import { OwnRecordsModule } from './students/own-records/own-records.module.js';
import { RequirementRemindersModule } from './students/requirement-reminders/requirement-reminders.module.js';
import { StudentRequirementsModule } from './students/student-requirements/student-requirements.module.js';
import { StudentsModule } from './students/students.module.js';
import { SubjectsModule } from './subjects/subjects.module.js';
import { TeachersModule } from './teachers/teachers.module.js';
import { TermsModule } from './terms/terms.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        appConfig,
        apiConfig,
        databaseConfig,
        storageConfig,
        authConfig,
        mailConfig,
        enrollmentConfig,
        gradesConfig,
      ],
      cache: true,
    }),
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createStorageOptions,
    }),
    ThrottlerModule.forRoot([
      // Per IP address, on every route: 100 requests a minute.
      { name: 'default', ttl: minutes(1), limit: 100 },
      // Per email, from any IP address, wherever the request body names an account. Not
      // per IP too: behind the admission portal's server, every applicant shares one.
      {
        name: 'account',
        ttl: minutes(15),
        limit: 5,
        skipIf: (context) => !accountEmail(context.switchToHttp().getRequest()),
        getTracker: (req) => `account:${accountEmail(req)}`,
      },
    ]),
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const mail = config.getOrThrow<MailConfig>('mail');

        return {
          // MAIL_TRANSPORT: development writes .eml files to var/mail; production uses smtp or resend.
          transport: createMailTransport(mail),
          // Mail bodies are HTML files in mail/templates, wrapped in mail/templates/layout.html
          templates: new FileTemplateEngine({
            dir: join(import.meta.dirname, 'mail/templates'),
            layout: 'layout',
            // Development reads the files for every mail, so edits show up without a restart
            cache: process.env['NODE_ENV'] === 'production',
          }),
          from: mail.from,
        };
      },
    }),
    AuthenticationModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // The auth app shared by every portal, not this API (APP_URL)
        const authUrl = config.getOrThrow<string>('app.authUrl');

        return {
          session: {
            absoluteTtl: '8h', // Signed out after 8 hours.
            idleTtl: '30m', // Signed out after 30 minutes.
          },
          // The pages the emailed links open
          emailVerification: { url: new URL('/verify-email', authUrl).href },
          passwordReset: {
            url: new URL('/reset-password', authUrl).href,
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
      useFactory: (config: ConfigService) => ({
        drizzle,
        connection: {
          connectionString: config.getOrThrow<string>('database.url'),
          // Fail a request after 5 seconds without a free connection, instead of waiting.
          connectionTimeoutMillis: 5000,
        },
      }),
    }),
    ScheduleModule.forRoot(),
    // Scheduled jobs run on one instance, through DrizzleLockStore.
    LocksModule.forRoot(),
    AuditLogModule,
    HealthModule,
    FilesModule,
    UsersModule,
    AuthModule,
    ApplicantsModule,
    ApplicationsModule,
    ApplicationDocumentsModule,
    EvaluationNotesModule,
    DecisionsModule,
    AdmissionsSummaryModule,
    DepartmentsModule,
    CoursesModule,
    SubjectsModule,
    TermsModule,
    CurriculaModule,
    TeachersModule,
    RequirementsModule,
    SectionsModule,
    SectionGradesModule,
    ClassAnnouncementsModule,
    SectionAttendanceModule,
    // Before the modules with `students/:id` routes, which would take "me" as an id.
    OwnRecordsModule,
    StudentsModule,
    StudentRequirementsModule,
    EnrollmentStatusModule,
    RequirementRemindersModule,
    EnrollmentsModule,
    LoadOverridesModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, DrizzleLockStore],
})
export class AppModule {}
