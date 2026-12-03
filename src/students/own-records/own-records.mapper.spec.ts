import { progressOf, visibleGrade } from './own-records.mapper.js';

describe('own records', () => {
  it.each([
    [[], 'not-taken'],
    [[null], 'in-progress'],
    [['failed'], 'failed'],
    [['failed', 'incomplete'], 'incomplete'],
    [['failed', null], 'in-progress'],
    [['failed', null, 'passed'], 'passed'],
  ] as const)('judges %j as %s', (seats, progress) => {
    expect(progressOf([...seats])).toBe(progress);
  });

  it('hides a grade until it is submitted', () => {
    const grade = { grade: '1.50', remarks: 'passed' } as const;

    expect(visibleGrade(null, grade)).toEqual({ grade: null, remarks: null });
    expect(visibleGrade(new Date(), grade)).toEqual(grade);
    expect(visibleGrade(new Date(), null)).toEqual({ grade: null, remarks: null });
  });
});
