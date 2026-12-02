import {
  applicationDecision,
  type ApplicationDecisionEnum,
} from '../../lib/enums/application-decision.js';
import {
  applicationStatus,
  type ApplicationStatusEnum,
} from '../../lib/enums/application-status.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { RuleViolation } from '../../lib/rule-violation.js';

/** Throws unless `decision` may follow the application's current status. */
export const requireDecidable = (
  status: ApplicationStatusEnum,
  decision: ApplicationDecisionEnum,
): void => {
  switch (status) {
    case applicationStatus.Draft:
      throw new RuleViolation(
        ruleCode.ApplicationNotSubmitted,
        "The application hasn't been submitted.",
      );
    case applicationStatus.Admitted:
      throw new RuleViolation(ruleCode.AlreadyAdmitted, 'The application is already admitted.');
    case applicationStatus.Rejected:
      throw new RuleViolation(ruleCode.ApplicationRejected, 'A rejection is final.');
    case applicationStatus.Waitlisted:
      if (decision === applicationDecision.Waitlisted) {
        throw new RuleViolation(
          ruleCode.AlreadyWaitlisted,
          'The application is already waitlisted.',
        );
      }
      return;
    case applicationStatus.Submitted:
    case applicationStatus.UnderReview:
      return;
  }
};
