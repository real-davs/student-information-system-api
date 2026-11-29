import { createUserSchema } from './create-user.dto.js';

describe('createUserSchema', () => {
  const valid = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    roles: ['registrar'],
  };

  it('takes the four name parts', () => {
    expect(
      createUserSchema.safeParse({
        ...valid,
        middleName: 'King',
        suffix: 'III',
      }).success,
    ).toBe(true);
  });

  it('rejects a blank first name', () => {
    expect(createUserSchema.safeParse({ ...valid, firstName: '  ' }).success).toBe(false);
  });

  it('rejects a suffix longer than 10 characters', () => {
    expect(createUserSchema.safeParse({ ...valid, suffix: 'x'.repeat(11) }).success).toBe(false);
  });

  it('rejects the old single name field', () => {
    const { firstName: _first, lastName: _last, ...rest } = valid;

    expect(createUserSchema.safeParse({ ...rest, name: 'Ada' }).success).toBe(false);
  });

  it('needs at least one role, and keeps each role once', () => {
    expect(createUserSchema.safeParse({ ...valid, roles: [] }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...valid, roles: ['nobody'] }).success).toBe(false);
    expect(createUserSchema.parse({ ...valid, roles: ['teacher', 'teacher'] }).roles).toEqual(['teacher']);
  });

  it('takes no password: the welcome link sets it', () => {
    expect(createUserSchema.parse({ ...valid, password: 'x'.repeat(12) })).not.toHaveProperty('password');
  });
});
