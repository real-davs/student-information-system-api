import type { User } from '../../users/entities/user.entity.js';
import { DecisionPolicy } from './decision.policy.js';

describe('DecisionPolicy', () => {
  const policy = new DecisionPolicy();
  const as = (id: string, ...roles: User['roles']) => ({ id, roles }) as User;
  const access = { ownerId: 'owner' };

  it('is for the registrar only', () => {
    expect(policy.read(as('r', 'registrar'))).toBe(true);
    expect(policy.create(as('r', 'registrar'))).toBe(true);
    for (const user of [null, as('owner', 'applicant', 'student'), as('a', 'admin', 'teacher')]) {
      expect(policy.read(user)).toBe(false);
      expect(policy.create(user)).toBe(false);
      expect(policy.decide(user, access)).toBe(false);
    }
  });

  it('lets a registrar decide any application but their own', () => {
    expect(policy.decide(as('r', 'registrar'), access)).toBe(true);
    expect(policy.decide(as('owner', 'applicant', 'registrar'), access)).toBe(false);
  });
});
