import { NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { applications } from '../database/schemas/applications/application.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { RuleViolation } from '../lib/rule-violation.js';

/**
 * For writes allowed only on a draft. Called inside the write's transaction: it
 * locks the application until the transaction ends, so a submit waits for the
 * write, and a write that comes after a submit sees it. A soft-deleted
 * application is missing.
 */
export const requireDraft = async (tx: Transaction, applicationId: string): Promise<void> => {
  const [found] = await tx
    .select({ status: applications.status, deletedAt: applications.deletedAt })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .for('update');

  if (found && found.deletedAt !== null) throw new NotFoundException('Application not found');

  if (found?.status !== applicationStatus.Draft) {
    throw new RuleViolation(ruleCode.ApplicationNotDraft, 'The application is no longer a draft.');
  }
};
