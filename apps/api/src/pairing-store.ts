import { readFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { Actor } from './domain.js';
import type { HouseholdStore } from './application.js';
import type { PairingStore } from './pairing.js';

export async function consumeTicket(digest:string, directory='/tmp/skwelahan-pair') {
  if (!/^[a-f0-9]{64}$/.test(digest)) return false;
  const path=directory+'/'+digest;
  const claimed = path + '.' + randomUUID() + '.claimed';
  try {
    await rename(path, claimed);
  } catch { return false; }
  try {
    const expiry = Number(await readFile(claimed, 'utf8'));
    const remaining = expiry - Date.now();
    return remaining > 0 && remaining <= 120000;
  } catch { return false; }
  finally {
    // A claimed file can never be redeemed, even if cleanup fails.
    await unlink(claimed).catch(() => {});
  }
}

export function pairingStore(pool:Pool,households:HouseholdStore):PairingStore {
  const db=drizzle(pool);
  return {
    consume:consumeTicket,
    createSession:households.createSession,
    async resolveParent(hash) {
      const parents=await db.execute<Actor>(sql`SELECT id AS "parentId", household_id AS "householdId" FROM parent_account LIMIT 2`);
      if(parents.rows.length===1)return parents.rows[0];
      if(parents.rows.length>1)return undefined;
      return households.bootstrap('My household','local_parent',hash);
    },
  };
}
