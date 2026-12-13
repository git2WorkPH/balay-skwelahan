export const sydney = 'Australia/Sydney';
const calendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: sydney, year: 'numeric', month: '2-digit', day: '2-digit' });

export function learningWeek(now: Date, offset: number) {
  const parts = calendarDate.formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  const monday = new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
  const fromMonday = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - fromMonday + offset * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
}
