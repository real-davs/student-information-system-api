import { createRequirementReviewSchema } from './create-requirement-review.dto.js';

describe('createRequirementReviewSchema', () => {
  const parse = (body: unknown) => createRequirementReviewSchema.safeParse(body);

  it('takes an approval or rejection with or without remarks', () => {
    for (const decision of ['approved', 'rejected']) {
      expect(parse({ decision }).success).toBe(true);
      expect(parse({ decision, remarks: 'Seen at the counter' }).success).toBe(true);
    }
  });

  it('requires remarks on a waiver', () => {
    expect(parse({ decision: 'waived', remarks: 'Transferee' }).success).toBe(true);
    for (const remarks of [undefined, null, '', '   ']) {
      const result = parse({ decision: 'waived', remarks });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(['remarks']);
    }
  });

  it('refuses any other decision, and over-long remarks', () => {
    expect(parse({ decision: 'submitted' }).success).toBe(false);
    expect(parse({ decision: 'approved', remarks: 'x'.repeat(1001) }).success).toBe(false);
  });
});
