import { mkdtemp, writeFile, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { consumeTicket } from './pairing-store.js';

it('rejects expired, malformed and replayed Mac tickets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pair-test-'));
  const digest = 'a'.repeat(64);
  const path = join(dir, digest);
  expect(await consumeTicket('../invalid',dir)).toBe(false);
  await writeFile(path,String(Date.now()-1));
  expect(await consumeTicket(digest,dir)).toBe(false);
  await writeFile(path,String(Date.now()+60000));
  const race = await Promise.all([consumeTicket(digest,dir),consumeTicket(digest,dir)]);
  expect(race.filter(Boolean)).toHaveLength(1);
  expect(await consumeTicket(digest,dir)).toBe(false);
  await rmdir(dir);
});
