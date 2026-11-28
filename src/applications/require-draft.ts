import { eq } from "drizzle-orm";
import type { Transaction } from "../database/database.js";
import { applications } from "../database/schema.js";
import { applicationStatus } from "../lib/enums/application-status.js";
import { ruleCode } from "../lib/enums/rule-code.js";
import { RuleViolation } from "../lib/rule-violation.js";

/**
 * For writes allowed only on a draft. Called inside the write's transaction, so
 * a submit can't happen between this check and the write.
 */
export const requireDraft = (tx: Transaction, applicationId: string): void => {
  const found = tx
    .select({ status: applications.status })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get();

  if (found?.status !== applicationStatus.Draft) {
    throw new RuleViolation(
      ruleCode.ApplicationNotDraft,
      "The application is no longer a draft.",
    );
  }
};
