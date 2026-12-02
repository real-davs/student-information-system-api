/** Today in `timeZone`, as YYYY-MM-DD, which compares correctly as a string. */
export const today = (timeZone: string, now = new Date()): string => {
  const parts = new Map(
    new Intl.DateTimeFormat('en', {
      timeZone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );

  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
};
