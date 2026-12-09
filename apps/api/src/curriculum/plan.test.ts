import { describe, expect, it } from 'vitest';
import { catalogueRelease, subjects } from './catalogue.js';
import { generatePlan, planInput } from './plan.js';
import { registrationChecklist } from './registry.js';

describe('NSW 2027 plan generation', () => {
  it.each([0, 3])('reproduces a 40-week year with all six learning areas for year %s', (yearLevel) => {
    const input = planInput.parse({ yearLevel, weeks: [10, 10, 10, 10] });
    const plan = generatePlan(input);
    expect(plan).toEqual(generatePlan(input));
    expect(plan.catalogueRelease).toBe(catalogueRelease);
    expect(plan.reviewStatus).toBe('mapping_review_pending');
    expect(plan.terms.flatMap((term) => term.weeks)).toHaveLength(40);
    for (const term of plan.terms) {
      expect(term.units.map(({ subject }) => subject)).toEqual(subjects.map(({ name }) => name));
      expect(term.units.every(({ mapping }) => mapping.source.startsWith('https://curriculum.nsw.edu.au/'))).toBe(true);
      expect(term.weeks.every(({ days }) => days.flatMap(({ activities }) => activities).length === 6)).toBe(true);
    }
  });

  it('keeps optional content additive and accepts a flexible independent schedule', () => {
    const input = planInput.parse({ yearLevel: 3, weeks: [2, 3, 4, 5], daysPerWeek: 2, christianEducation: true, mode: 'independent' });
    const plan = generatePlan(input);
    expect(plan.terms.map(({ weeks }) => weeks.length)).toEqual([2, 3, 4, 5]);
    expect(plan.optionalSubjects).toEqual(['Christian education']);
    expect(plan.terms[0]?.units).toHaveLength(6);
    expect(plan.terms[0]?.weeks[0]?.days).toEqual([{ number: 1, activities: [] }, { number: 2, activities: [] }]);
    expect(planInput.safeParse({ yearLevel: 3, weeks: [0, 10, 10, 10] }).success).toBe(false);
  });
});

describe('NSW registration checklist', () => {
  it('switches policy at the application date and applies renewal requirements separately', () => {
    expect(registrationChecklist('2026-12-31', 'initial').release).toBe('NSW-G26');
    const first = registrationChecklist('2027-01-01', 'initial');
    expect(first.release).toBe('NSW-R27-v1');
    expect(first.items.some(({ id }) => id === 'NSW-07')).toBe(false);
    expect(registrationChecklist('2027-01-01', 'renewal').items.some(({ id }) => id === 'NSW-07')).toBe(true);
  });
});
