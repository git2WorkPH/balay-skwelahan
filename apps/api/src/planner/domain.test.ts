import { describe, expect, it } from 'vitest';
import { calendar, occurrenceInput, participationInput, weeklyDates } from './domain.js';

const id = '1e834099-d868-4ed6-8e6c-4a7d54abe6b3';
const occurrence = { requestId: id, title: 'Fiction reading', subject: 'English', date: '2027-10-01', time: null, minutes: 20, learners: [id] };

describe('planner date and record rules', () => {
  it('repeats on the same calendar weekday over the Sydney daylight-saving boundary', () => {
    expect(weeklyDates('2027-10-01', 3)).toEqual(['2027-10-01', '2027-10-08', '2027-10-15']);
  });
  it('rejects malformed and out-of-range schedules and normalises repeat learner IDs', () => {
    expect(occurrenceInput.safeParse({ ...occurrence, date: 'invalid' }).success).toBe(false);
    expect(occurrenceInput.safeParse({ ...occurrence, date: '2099-12-30', repeatWeeks: 2 }).success).toBe(false);
    expect(occurrenceInput.safeParse({ ...occurrence, learners: [id, id.toUpperCase()] }).success).toBe(false);
    expect(calendar.safeParse({ from: '2027-02-01', to: '2027-01-31' }).success).toBe(false);
  });
  it('requires actual delivery only for a completed participation', () => {
    const input = { expectedRevision: 1, expectedOccurrenceRevision: 1, actualMinutes: null };
    expect(participationInput.safeParse({ ...input, state: 'completed', actualDate: null }).success).toBe(false);
    expect(participationInput.safeParse({ ...input, state: 'skipped', actualDate: '2027-10-01' }).success).toBe(false);
    expect(participationInput.safeParse({ ...input, state: 'completed', actualDate: '2027-10-01' }).success).toBe(true);
  });
});
