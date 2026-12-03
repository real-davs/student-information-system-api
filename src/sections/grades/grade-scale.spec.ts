import gradesConfig from '../../config/grades.js';
import { normalizeGrade, remarksFor } from './grade-scale.js';

describe('grade scale', () => {
  it('writes grades with two decimals', () => {
    expect([1, 1.5, '1.5', '1.50', '2.25'].map(normalizeGrade)).toEqual(['1.00', '1.50', '1.50', '1.50', '2.25']);
  });

  it('derives the remarks from the scale', () => {
    const scale = gradesConfig();
    expect(remarksFor(scale, '1.00')).toBe('passed');
    expect(remarksFor(scale, '3.00')).toBe('passed');
    expect(remarksFor(scale, '5.00')).toBe('failed');
    expect(remarksFor(scale, null)).toBe('incomplete');
  });

  it("follows another school's scale", () => {
    const scale = { allowed: ['74.00', '75.00', '100.00'], passing: ['75.00', '100.00'] };
    expect(remarksFor(scale, '100.00')).toBe('passed');
    expect(remarksFor(scale, '74.00')).toBe('failed');
  });
});
