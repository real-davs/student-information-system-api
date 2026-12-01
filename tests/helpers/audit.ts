import { AuthenticationContext } from '@nestjs/authentication';
import { asc } from 'drizzle-orm';
import type { Database } from '../../src/database/database.js';
import type { User } from '../../src/users/entities/user.entity.js';
import { AuditService } from '../../src/audit-log/audit.service.js';
import { auditLog } from '../../src/database/schemas/audit-log/audit-log.js';

/**
 * An AuditService for specs, and `asUser()` to run code as a causer. They share
 * one context: each AuthenticationContext keeps its own scope. Outside `asUser()`
 * the causer is null.
 */
export const auditing = () => {
  const context = new AuthenticationContext<User>();

  return {
    audit: new AuditService(context),
    asUser: <R>(id: string, fn: () => R): R =>
      context.run(
        {
          user: {
            id,
            name: 'Causer',
            email: 'causer@example.com',
            emailVerifiedAt: null,
            deactivatedAt: null,
            roles: [],
          },
        },
        fn,
      ),
  };
};

/** Every audit entry, oldest first. */
export const auditEntries = (database: Database) =>
  database.select().from(auditLog).orderBy(asc(auditLog.id));
