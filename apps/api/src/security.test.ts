import { describe, expect, it } from 'vitest';
import { credentials, learnerInput } from './domain.js';
import { security } from './security.js';

describe('foundation credentials and profiles', () => {
  it('uses independent salts and verifies only the supplied password', async () => {
    const password = 'Synthetic-password-only';
    const first = await security.hash(password);
    expect(first).not.toBe(await security.hash(password));
    expect(await security.verify(password, first)).toBe(true);
    expect(await security.verify('different-password', first)).toBe(false);
  });

  it('rejects extra personal fields in learner profiles', () => {
    expect(learnerInput.parse({ displayName: '  Learner A  ' })).toEqual({ displayName: 'Learner A' });
    expect(learnerInput.safeParse({ displayName: 'Learner A', dateOfBirth: '2000-01-01' }).success).toBe(false);
    expect(credentials.safeParse({ username: 'parent_a', password: 'short' }).success).toBe(false);
  });
});
