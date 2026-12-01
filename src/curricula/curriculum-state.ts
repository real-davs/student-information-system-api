import type { CurriculumStatusEnum } from '../lib/enums/curriculum-status.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { RuleViolation } from '../lib/rule-violation.js';

/**
 * Only a draft can be edited, including its subjects and requisites: a
 * published curriculum is `curriculum-locked`, a proposed one
 * `curriculum-not-draft` until it is returned to draft.
 */
export const requireDraft = ({ status }: { status: CurriculumStatusEnum }): void => {
  if (status === 'published') {
    throw new RuleViolation(ruleCode.CurriculumLocked, 'A published curriculum cannot be changed.');
  }
  if (status === 'proposed') {
    throw new RuleViolation(
      ruleCode.CurriculumNotDraft,
      'Return the curriculum to draft before changing it.',
    );
  }
};

/** For propose (from draft) and return-to-draft and publish (from proposed). */
export const requireStatus = (
  { status }: { status: CurriculumStatusEnum },
  wanted: 'draft' | 'proposed',
): void => {
  if (status === wanted) return;
  throw wanted === 'draft'
    ? new RuleViolation(ruleCode.CurriculumNotDraft, 'The curriculum is not a draft.')
    : new RuleViolation(ruleCode.CurriculumNotProposed, 'The curriculum is not proposed.');
};
