# Student Information System API

The backend of a student information system for educational institutions. It provides a single, secure API for managing the student lifecycle, from admission through enrollment to class records, with access controlled by each user's role.

The API supports four portals: Admission, Enrollment, Student and Teacher. The system serves five roles: applicant, registrar, student, teacher and admin.

## Features

### Admission Portal

Used by applicants and the registrar.

- Applicant profiles
- Applications and application review
- Document upload and verification, required before admission
- Evaluation notes
- Admission decisions and student number assignment
- Admissions summary
- Application status emails

### Enrollment Portal

Used by the registrar.

- Departments, including department heads, the department tree and logos
- Courses and subjects
- Academic terms
- Curricula, with approval, publishing and subject requisites
- Teacher records
- Student records, consent and curriculum changes
- Requirements, with file uploads on a student's behalf, reviews and reminders
- Enrollment clearance
- Class sections and teacher assignment
- Enrollments, drops and load overrides
- Grade and attendance viewing, and grade unlocking

### Student Portal

Used by students.

- Own student record
- Class schedule and enrolled subjects
- Grades
- Requirements and enrollment clearance status
- Attendance
- Curriculum progress
- Class announcements for enrolled sections

### Teacher Portal

Used by teachers.

- Own teacher record
- Grade entry and submission
- Attendance recording
- Class announcement management

### Shared across the platform

- Sign-up, sign-in, email verification and password reset
- User management, including activation and deactivation
- Role-based permissions and record ownership
- Audit log
- Account emails
- File storage on local disk or S3-compatible services, with signed download links

## Tech stack

| Area                             | Technology                                          |
| -------------------------------- | --------------------------------------------------- |
| Runtime                          | Node.js 24 or later, pnpm 12                        |
| Language                         | TypeScript (ESM)                                    |
| Framework                        | NestJS 12 on Express                                |
| Database                         | PostgreSQL 18                                       |
| ORM and migrations               | Drizzle ORM and Drizzle Kit (1.0 release candidate) |
| Validation                       | Zod 4                                               |
| Authentication and authorization | `@nestjs/authentication`, `@nestjs/authorization`   |
| Rate limiting                    | `@nestjs/throttler`                                 |
| Mail and file storage            | `@nestjs/mail`, `@nestjs/storage`                   |
| API documentation                | OpenAPI with `@nestjs/swagger` and `zod-openapi`    |
| Testing                          | Vitest, Supertest, PGlite                           |
| Code quality and CI              | oxlint, oxfmt, GitHub Actions                       |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 24 or later
- [pnpm](https://pnpm.io) (the version is pinned in `package.json`)
- [Docker](https://www.docker.com) with Compose, or your own PostgreSQL server

### Setup

1. Install the dependencies:

   ```bash
   pnpm install
   ```

2. Create your environment file:

   ```bash
   cp .env.example .env
   ```

3. Set `STORAGE_SIGNING_KEY` in `.env`. The default local storage driver requires at least 32 characters. This command generates a suitable value:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. Start PostgreSQL:

   ```bash
   docker compose up -d postgres
   ```

   This creates the `sis` development database and the `sis_test` test database. If you use your own server, create both and update `DATABASE_URL` and `TEST_DATABASE_URL`.

5. Create the tables:

   ```bash
   pnpm database:migrate
   ```

6. Optional: add demo data. The command is safe to run more than once, and refuses to run in production.

   ```bash
   pnpm build && pnpm database:seed
   ```

   This creates a login for each role, such as `registrar@college.test`, all with the password `password`, and a sample catalog, curriculum, term and sections. Add `--admissions` for 13 sample applications with documents.

7. Start the development server:

   ```bash
   pnpm start:dev
   ```

### Run with Docker

The [`Dockerfile`](Dockerfile) builds a production image of the API. To run it with the Compose database, set `STORAGE_SIGNING_KEY` in `.env` (setup steps 2 and 3), then:

```bash
docker compose up -d --build
```

This builds the `sis-api` image, applies the migrations, and starts the API at `http://localhost:3000/api/v1`. It reads `.env`, except that `DATABASE_URL` points at the Compose database and `NODE_ENV` defaults to `development`, so the `file` mail transport and the Swagger UI work. Set `NODE_ENV=production` in `.env` to run with the production rules (see [Configuration](#configuration)). Uploaded files and written mail are kept in the `api-storage` and `api-mail` volumes.

To run the API on the host with `pnpm start:dev` instead, start only the database with `docker compose up -d postgres`. The scripts run inside the container:

```bash
docker compose run --rm api node dist/scripts/seed.js
docker compose run --rm api node dist/scripts/create-user.js <email> <role> --first-name … --last-name …
```

In production, run the image with the settings from [Configuration](#configuration) and apply the migrations before each release with `node dist/scripts/migrate.js`, which needs only `DATABASE_URL`:

```bash
IMAGE=ghcr.io/real-davs/student-information-system-api:0.2.0
docker run --rm --env-file .env.production "$IMAGE" node dist/scripts/migrate.js
docker run -d --env-file .env.production -p 3000:3000 -v sis-storage:/app/storage "$IMAGE"
```

`docker run --env-file` reads each value literally, quotes included, unlike Compose and `.env`. Write `.env.production` without quotes, such as `STORAGE_DRIVER=local` and `MAIL_FROM=Student Information System <sis@example.com>`. A quoted value reaches the app with its quotes: a quoted `STORAGE_DRIVER`, for example, stops it from starting.

The image runs as the unprivileged `node` user, listens on `PORT` (3000), and checks itself at `/api/v1/health`.

Each GitHub release publishes the image to GitHub Container Registry as `ghcr.io/real-davs/student-information-system-api:<version>`, also tagged `<major>.<minor>`, and `latest` for full releases. Deploy that image instead of building on the server.

## Configuration

Settings come from environment variables. [`.env.example`](.env.example) documents the full list. These are the main ones:

| Variable                                             | Default                      | Purpose                                                               |
| ---------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------- |
| `PORT`                                               | `3000`                       | Port the API listens on                                               |
| `DATABASE_URL`                                       | the Compose database         | PostgreSQL connection string                                          |
| `TEST_DATABASE_URL`                                  | none (set in `.env.example`) | Disposable database for `pnpm test:pg`. Its name must end in `_test`. |
| `APP_URL`                                            | `http://localhost:3000`      | The API's own address, used in signed file links                      |
| `APP_TIMEZONE`                                       | `UTC`                        | The school's time zone, for calendar rules such as "today"            |
| `AUTH_URL`                                           | `http://localhost:3001`      | The authentication frontend that email links open                     |
| `ADMISSION_PORTAL_URL`                               | `http://localhost:3002`      | The admission portal that application status emails open              |
| `API_PREFIX`, `API_VERSION`                          | `api`, `1`                   | Route prefix and URI version                                          |
| `TRUST_PROXY`                                        | empty                        | Proxies allowed to forward the client IP address                      |
| `AUTH_PASSWORD_LINK_MINUTES`                         | `1440`                       | Lifetime of password reset and welcome links                          |
| `MAIL_TRANSPORT`                                     | `file`                       | `file`, `smtp` or `resend`                                            |
| `MAIL_DIRECTORY`                                     | `var/mail`                   | Where the `file` transport writes `.eml` files                        |
| `SMTP_URL`, `RESEND_API_KEY`                         | none                         | Required by the `smtp` and `resend` transports                        |
| `STORAGE_DRIVER`                                     | `local`                      | `local` or `s3`                                                       |
| `STORAGE_SIGNING_KEY`                                | none                         | Signs local download links (32 characters or more)                    |
| `FILE_DOWNLOAD_URL_MINUTES`                          | `5`                          | Lifetime of a download link                                           |
| `S3_*`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | see `.env.example`           | S3-compatible storage settings                                        |

When `NODE_ENV=production`:

- `DATABASE_URL`, `AUTH_URL` and `ADMISSION_PORTAL_URL` are required.
- `MAIL_TRANSPORT` must be `smtp` or `resend`.
- The Swagger UI is turned off.
- Set `APP_URL` to the API's public address.
- Set `APP_TIMEZONE` to the school's time zone, such as `Asia/Manila`.

## Usage

With the default settings, the base URL is `http://localhost:3000/api/v1`. Outside production, interactive API documentation (Swagger UI) is at `http://localhost:3000/api`.

### Quick start

The examples assume the default `file` mail transport. No frontend is included, so the links in emails open pages that don't exist: send the token to the API instead, as step 3 does.

1. Check that the API is running:

   ```bash
   curl http://localhost:3000/api/v1/health
   ```

2. Sign up. New accounts get the applicant role. Passwords must be 12 to 128 characters.

   ```bash
   curl -X POST http://localhost:3000/api/v1/auth/sign-up \
     -H 'Content-Type: application/json' \
     -d '{"firstName":"Alex","lastName":"Reyes","email":"alex@example.com","password":"a-long-example-password"}'
   ```

3. Verify the email address, which most resource routes require. The API writes the verification email to `var/mail`. Its content is encoded, so use this command to read the token from the newest message:

   ```bash
   TOKEN=$(node -e '
     const mail = require("node:fs").readFileSync(process.argv[1], "utf8")
       .replace(/=\r?\n/g, "").replace(/=3D/g, "=");
     console.log(decodeURIComponent(mail.match(/verify-email\?token=([^"\s)&<]+)/)[1]));
   ' "$(ls -t var/mail/*.eml | head -n 1)")

   curl -X POST http://localhost:3000/api/v1/auth/email/verify \
     -H 'Content-Type: application/json' \
     -d "{\"token\":\"$TOKEN\"}"
   ```

4. Sign in. The response contains `token`, `expiresAt` and `user`.

   ```bash
   curl -X POST http://localhost:3000/api/v1/auth/sign-in \
     -H 'Content-Type: application/json' \
     -d '{"email":"alex@example.com","password":"a-long-example-password"}'
   ```

5. Send the token as a bearer token:

   ```bash
   curl http://localhost:3000/api/v1/me \
     -H 'Authorization: Bearer <token>'
   ```

### Staff accounts

Both commands run against the built app, so run `pnpm build` first. Valid roles are `applicant`, `registrar`, `student`, `teacher` and `admin`.

Create an account. The user receives a welcome email with a link to set a password.

```bash
pnpm users:create admin@example.com admin --first-name Sam --last-name Cruz
```

Grant a role to an existing account. Staff roles require a verified email address.

```bash
pnpm roles:grant alex@example.com registrar
```

### Routes

All paths are relative to the base URL. The Swagger UI documents request and response schemas.

| Path                                                          | Purpose                                  |
| ------------------------------------------------------------- | ---------------------------------------- |
| `/health`                                                     | Health check                             |
| `/auth/sign-up`, `/auth/sign-in`, `/auth/logout`              | Registration and sessions                |
| `/auth/email/verify`, `/auth/email/verification-notification` | Email verification                       |
| `/auth/password/forgot`, `/auth/password/reset`               | Password reset                           |
| `/me`, `/auth/user`                                           | The signed-in user and their permissions |
| `/users`                                                      | User management, roles and activation    |
| `/applicants`                                                 | Applicant profiles                       |
| `/applications`                                               | Applications, submission and review      |
| `/application/documents`                                      | Application documents and downloads      |
| `/admissions/summary`                                         | Admissions dashboard numbers             |
| `/departments`                                                | Departments and logos                    |
| `/courses`                                                    | Courses                                  |
| `/subjects`                                                   | Subjects                                 |
| `/audit-log`                                                  | Audit log                                |
| `/files`                                                      | Signed download links for local storage  |

### API conventions

- **Data format:** JSON keys are camelCase, IDs are UUID strings (audit log IDs are the exception) and dates are UTC ISO 8601 strings.
- **Lists:** paginated lists return `{ "data": [], "meta": { "page", "perPage", "total", "lastPage" } }`. They accept `page`, `perPage` (default 15, maximum 100) and `sort` (prefix with `-` for descending). Supported `filter[...]` and `include` values vary by route, and unsupported values return a 422.
- **Validation errors:** invalid input returns a 422 with `"message": "Validation failed"` and an `errors` list of `{ "path", "message" }`. A request that can't be read, such as malformed JSON or a missing upload file, returns a 400, as does an invalid or expired email link.
- **Conflicts:** business rule violations, duplicates and other state conflicts return a 409. Business rule violations also include a stable `rule` code. Use that code in clients instead of the message text.
- **Authorization:** routes are denied by default. Applicants can access only their own records.
- **Sessions:** a session ends after 8 hours, or after 30 minutes without activity.
- **Rate limits:** each IP address can make 100 requests per minute. Sign-up, sign-in and forgot-password have stricter limits, and requests that name an account by email are also limited per email address.

## Scripts

| Command                             | Description                                               |
| ----------------------------------- | --------------------------------------------------------- |
| `pnpm start`                        | Start the app with SWC and type checking                  |
| `pnpm start:dev`                    | Start the app in watch mode                               |
| `pnpm build`                        | Build to `dist/`                                          |
| `pnpm start:prod`                   | Run the built app                                         |
| `pnpm database:generate`            | Generate a migration from schema changes                  |
| `pnpm database:check`               | Check the migration history                               |
| `pnpm database:migrate`             | Apply migrations                                          |
| `pnpm database:migrate:prod`        | Apply migrations without drizzle-kit (requires a build)   |
| `pnpm database:seed`                | Seed demo data (requires a build)                         |
| `pnpm users:create`                 | Create an account (requires a build)                      |
| `pnpm roles:grant`                  | Grant a role (requires a build)                           |
| `pnpm openapi:export`               | Write the spec to `openapi.json` (requires a build)       |
| `pnpm format` / `pnpm format:check` | Format the code, or check formatting                      |
| `pnpm lint`                         | Lint, treating warnings as errors                         |
| `pnpm types:check`                  | Check types                                               |
| `pnpm test`                         | Run unit tests                                            |
| `pnpm test:watch`                   | Run unit tests in watch mode                              |
| `pnpm test:cov`                     | Run unit tests with coverage                              |
| `pnpm test:debug`                   | Run unit tests with the debugger                          |
| `pnpm test:e2e`                     | Run end-to-end tests                                      |
| `pnpm test:pg`                      | Run concurrency tests against PostgreSQL                  |
| `pnpm ci:check`                     | Run a dependency audit, all checks, all tests and a build |

## Testing

`pnpm test` and `pnpm test:e2e` use PGlite, an in-process PostgreSQL, so they don't need a database server.

`pnpm test:pg` tests row locking against the PostgreSQL database in `TEST_DATABASE_URL`. `pnpm ci:check` includes these tests.

> [!WARNING]
> `pnpm test:pg` erases everything in the `TEST_DATABASE_URL` database. Never point it at a database that holds data you want to keep.

## Project layout

```text
src/
├── main.ts            # Starts the app
├── app.module.ts      # Root module
├── app.setup.ts       # Setup shared by the app and e2e tests
├── <feature>/         # One module per feature, such as courses/
├── config/            # Environment-based configuration
├── database/          # Drizzle schemas and migrations
├── lib/               # Shared helpers
├── mail/templates/    # Email templates
├── openapi/           # OpenAPI setup
└── scripts/           # Command-line tasks
tests/                 # End-to-end and concurrency tests
```

## Security

Don't report vulnerabilities in public issues. See the [security policy](SECURITY.md) to report one privately.

## Contributing

- Read [AGENTS.md](AGENTS.md) for the code layout and conventions.
- After changing a database schema, run `pnpm database:generate`, review the SQL, run `pnpm database:check` and commit the migration.
- Before opening a pull request, run the checks in the [pull request template](.github/pull_request_template.md). CI also checks migrations, types and end-to-end and concurrency tests.

## License

Copyright (c) 2026 Davis Tumbaga. All rights reserved. This project is not open source (`UNLICENSED`). See [LICENSE](LICENSE).
