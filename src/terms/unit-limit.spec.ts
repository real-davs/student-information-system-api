import { MIDYEAR_UNIT_LIMIT, resolveUnitLimit } from './unit-limit.js';

describe('resolveUnitLimit', () => {
  it('gives a new midyear term the default when no limit is given', () => {
    expect(resolveUnitLimit({ term: 'midyear', requested: undefined })).toBe(MIDYEAR_UNIT_LIMIT);
    expect(resolveUnitLimit({ term: 'midyear', requested: null })).toBe(MIDYEAR_UNIT_LIMIT);
    expect(resolveUnitLimit({ term: 'midyear', requested: 9 })).toBe(9);
  });

  it('leaves a regular term without a limit unless one is given', () => {
    expect(resolveUnitLimit({ term: 'first', requested: undefined })).toBeNull();
    expect(resolveUnitLimit({ term: 'second', requested: 21 })).toBe(21);
  });

  it('keeps the stored limit when the request leaves it out', () => {
    const previous = { term: 'first' as const, defaultUnitLimit: 21 };
    expect(resolveUnitLimit({ term: 'second', requested: undefined, previous })).toBe(21);
    expect(resolveUnitLimit({ term: 'first', requested: null, previous })).toBeNull();
  });

  it('gives a term moved to midyear the default when it has no limit', () => {
    const previous = { term: 'first' as const, defaultUnitLimit: null };
    expect(resolveUnitLimit({ term: 'midyear', requested: undefined, previous })).toBe(MIDYEAR_UNIT_LIMIT);
  });

  it('clears the limit of a term moved away from midyear, unless the request sets one', () => {
    const previous = { term: 'midyear' as const, defaultUnitLimit: MIDYEAR_UNIT_LIMIT };
    expect(resolveUnitLimit({ term: 'first', requested: undefined, previous })).toBeNull();
    expect(resolveUnitLimit({ term: 'first', requested: 18, previous })).toBe(18);
    // Staying midyear keeps it.
    expect(resolveUnitLimit({ term: 'midyear', requested: undefined, previous })).toBe(MIDYEAR_UNIT_LIMIT);
  });
});
