import { ConflictException } from '@nestjs/common';
import {
  fullName,
  hasChanges,
  isUniqueViolation,
  normalizeEmail,
  rejectDuplicateEmail,
  rejectReferenced,
} from './utils.js';

describe('fullName', () => {
  it('joins first, middle, last, then the suffix', () => {
    expect(
      fullName({
        firstName: 'Jose',
        middleName: 'Protacio',
        lastName: 'Rizal',
        suffix: 'Jr.',
      }),
    ).toBe('Jose Protacio Rizal Jr.');
  });

  it('skips a null or omitted middle name and suffix', () => {
    expect(
      fullName({
        firstName: 'Jose',
        middleName: null,
        lastName: 'Rizal',
        suffix: null,
      }),
    ).toBe('Jose Rizal');
    expect(fullName({ firstName: 'Jose', lastName: 'Rizal' })).toBe('Jose Rizal');
  });

  it('leaves no double space for a blank part', () => {
    expect(fullName({ firstName: 'Jose', middleName: '  ', lastName: 'Rizal' })).toBe('Jose Rizal');
  });

  it('trims each part', () => {
    expect(fullName({ firstName: ' Jose ', lastName: ' Rizal ' })).toBe('Jose Rizal');
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ada@Example.com ')).toBe('ada@example.com');
  });

  it('applies Unicode NFC so decomposed and composed forms match', () => {
    // "e" followed by a combining acute accent (U+0301) must become the single code point U+00E9
    const decomposed = 'jose' + String.fromCharCode(0x0301) + '@example.com';
    const composed = 'jos' + String.fromCharCode(0x00e9) + '@example.com';

    expect(normalizeEmail(decomposed)).toBe(composed);
  });
});

describe('rejectDuplicateEmail', () => {
  it('turns a wrapped unique violation into a conflict', () => {
    // The shape of DrizzleQueryError: the driver's error is the cause.
    const error = new Error('Failed query', {
      cause: Object.assign(new Error('duplicate'), { code: '23505', constraint: 'users_email_key' }),
    });

    expect(() => rejectDuplicateEmail(error)).toThrow(ConflictException);
  });

  it('rethrows any other error unchanged', () => {
    const error = new Error('connection lost');

    expect(() => rejectDuplicateEmail(error)).toThrow(error);
  });

  it('rethrows a value that has no error code', () => {
    // The thrown value is null, so there is no message or class to match.
    // oxlint-disable-next-line vitest/require-to-throw-message
    expect(() => rejectDuplicateEmail(null)).toThrow();
  });
});

describe('isUniqueViolation', () => {
  const error = new Error('Failed query', {
    cause: Object.assign(new Error('duplicate key value'), { code: '23505', constraint: 'applicants_user_id_key' }),
  });

  it('can ask about one constraint', () => {
    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(error, 'applicants_user_id_key')).toBe(true);
    expect(isUniqueViolation(error, 'applicants_email_key')).toBe(false);
  });
});

describe('rejectReferenced', () => {
  const failure = (code: string, message: string) =>
    new Error('Failed query', {
      cause: Object.assign(new Error(message), { code }),
    });

  // 23001 is what `on delete restrict` can raise.
  it.each(['23503', '23001'])('turns foreign key error %s into a conflict', (code) => {
    expect(() => rejectReferenced('In use')(failure(code, 'violates foreign key constraint'))).toThrow(
      ConflictException,
    );
  });

  it('leaves a raised exception of our own alone', () => {
    const error = failure('P0001', 'no deletes on Sundays');

    expect(() => rejectReferenced('In use')(error)).toThrow(error);
  });
});

describe('hasChanges', () => {
  it('is false when every value is undefined', () => {
    expect(hasChanges({})).toBe(false);
    expect(hasChanges({ name: undefined })).toBe(false);
  });

  it('counts null as a change', () => {
    expect(hasChanges({ suffix: null })).toBe(true);
  });
});
