import { createDecisionSchema } from './create-decision.dto.js';

describe('decision input', () => {
  it.each([
    { decision: 'admitted' },
    { decision: 'waitlisted', reason: 'Full' },
    { decision: 'rejected', reason: 'x'.repeat(1000) },
  ])('accepts %o', (body) => {
    expect(createDecisionSchema.parse(body)).toEqual(body);
  });

  it.each([
    {},
    { decision: 'draft' },
    { decision: 'under-review' },
    { decision: 'rejected' },
    { decision: 'rejected', reason: '   ' },
    { decision: 'rejected', reason: 'x'.repeat(1001) },
    { decision: 'admitted', reason: 'x'.repeat(1001) },
  ])('refuses %o', (body) => {
    expect(createDecisionSchema.safeParse(body).success).toBe(false);
  });

  it('trims the reason', () => {
    expect(createDecisionSchema.parse({ decision: 'rejected', reason: ' Late ' })).toEqual({
      decision: 'rejected',
      reason: 'Late',
    });
  });
});
