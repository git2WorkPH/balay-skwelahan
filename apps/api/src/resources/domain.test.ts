import { describe, expect, it } from 'vitest';
import { curatedProvider } from './catalogue.js';
import { cleanPublicURL, matches, rank } from './domain.js';

describe('local resource catalogue', () => {
  it('contains safe original URLs and distinguishes provider access from reuse', () => {
    for (const resource of curatedProvider.list()) {
      expect(cleanPublicURL(resource.url)).toBe(resource.url);
      expect(resource.licence).toContain('Link only');
      expect(resource.verifiedOn).toBe('2026-12-09');
    }
  });
  it.each([
    'http://example.org/lesson', 'https://127.0.0.1/lesson', 'https://2130706433/lesson',
    'https://[::1]/', 'https://device.local/lesson', 'https://example.org:8443/', 'https://user@example.org/',
    'https://example.org/lesson?profile=test', 'https://example.org/lesson#test', 'https://example.org/lesson\n',
  ])('rejects an unsuitable external link (%s)', (value) => {
    expect(cleanPublicURL(value)).toBeUndefined();
  });
  it('finds and explains a verified resource match', () => {
    const fraction = curatedProvider.list().find(({ title }) => title === 'Fractions: Intro')!;
    const input = { q: 'fractions phet', subject: 'Mathematics', stage: 'Stage 2' } as const;
    expect(matches(fraction, input)).toBe(true);
    expect(matches(fraction, { ...input, stage: 'Stage 1' })).toBe(false);
    expect(rank(fraction, { ...input, objective: 'compare fractions' }).reasons)
      .toEqual(['Subject match', 'Stage match', 'Learning objective match', 'Verified free', 'No account indicated']);
  });
});
