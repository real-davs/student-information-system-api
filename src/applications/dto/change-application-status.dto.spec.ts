import { changeApplicationStatusSchema } from './change-application-status.dto.js';

describe('application status input', () => {
  it.each(['admitted', 'waitlisted', 'rejected'])('lets a decision set %s', (status) => {
    expect(changeApplicationStatusSchema.safeParse({ status }).success).toBe(true);
  });

  it.each(['draft', 'submitted', 'under-review', 'unknown'])('refuses %s', (status) => {
    expect(changeApplicationStatusSchema.safeParse({ status }).success).toBe(false);
  });
});
