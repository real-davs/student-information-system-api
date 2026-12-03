import { countedTenths, unitLimitTenths } from './unit-load.js';

describe('countedTenths', () => {
  it('adds exactly, without subjects that do not count', () => {
    const counts = (units: number) => ({ units, countsTowardLoad: true });
    expect(countedTenths([counts(0.1), counts(0.2), { units: 3, countsTowardLoad: false }])).toBe(3);
    expect(countedTenths([])).toBe(0);
  });
});

describe('unitLimitTenths', () => {
  const limit = (override: number | null, termDefault: number | null, prescribedTenths: number) =>
    unitLimitTenths({ override, termDefault, prescribedTenths });

  it('prefers the override, then the term, then the prescribed load', () => {
    expect(limit(9, 6, 180)).toBe(90);
    expect(limit(null, 6, 180)).toBe(60);
    expect(limit(null, null, 185)).toBe(185);
    expect(limit(null, null, 0)).toBe(0);
  });

  it('never goes above 24 units', () => {
    expect(limit(30, null, 0)).toBe(240);
    expect(limit(null, 30, 0)).toBe(240);
    expect(limit(null, null, 255)).toBe(240);
  });
});
