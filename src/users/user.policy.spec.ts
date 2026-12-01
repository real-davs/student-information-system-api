import type { User } from './entities/user.entity.js';
import { UserPolicy } from './user.policy.js';

describe('UserPolicy', () => {
  const policy = new UserPolicy();
  const userWith = (...roles: User['roles']): User => ({
    id: 'u1',
    name: 'Ada',
    email: 'ada@example.com',
    emailVerifiedAt: '2026-11-27T08:00:00.000Z',
    deactivatedAt: null,
    roles,
  });

  it.each(['applicant', 'registrar', 'student', 'teacher'] as const)('limits a %s to their own account', (name) => {
    const user = userWith(name);

    for (const ability of ['view', 'update'] as const) {
      expect(policy[ability](user, 'u1')).toBe(true);
      expect(policy[ability](user, 'u2')).toBe(false);
    }
    expect(policy.create(user)).toBe(false);
    expect(policy.list(user)).toBe(false);
    expect(policy.assignRole(user)).toBe(false);
    expect(policy.activate(user)).toBe(false);
    expect(policy.deactivate(user)).toBe(false);
  });

  it('lets an admin who also holds other roles manage every account', () => {
    const admin = userWith('applicant', 'admin');

    for (const ability of ['view', 'update'] as const) {
      expect(policy[ability](admin, 'u2')).toBe(true);
    }
    expect(policy.create(admin)).toBe(true);
    expect(policy.list(admin)).toBe(true);
    expect(policy.assignRole(admin)).toBe(true);
    expect(policy.activate(admin)).toBe(true);
    expect(policy.deactivate(admin)).toBe(true);
  });

  it('denies a guest', () => {
    expect(policy.view(null, 'u1')).toBe(false);
    expect(policy.create(null)).toBe(false);
  });
});
