import { today } from './calendar.js';

describe('today', () => {
  it.each([
    ['UTC', '2026-12-31T23:59:59.999Z', '2026-12-31'],
    ['Asia/Manila', '2026-12-31T15:59:59.999Z', '2026-12-31'],
    ['Asia/Manila', '2026-12-31T16:00:00.000Z', '2027-01-01'],
    ['America/New_York', '2027-01-01T04:59:59.999Z', '2026-12-31'],
    ['America/New_York', '2026-03-08T05:00:00.000Z', '2026-03-08'],
  ])('in %s at %s is %s', (timeZone, now, date) => {
    expect(today(timeZone, new Date(now))).toBe(date);
  });
});
