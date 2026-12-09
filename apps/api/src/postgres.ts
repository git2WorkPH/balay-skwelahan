import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { HouseholdStore } from './application.js';
import type { Actor, Learner } from './domain.js';

export function postgresStore(pool: Pool): HouseholdStore {
  const db = drizzle(pool);
  return {
    bootstrap: (name, username, hash) => db.transaction(async (tx) => {
      const household = await tx.execute<{ id: string }>(sql`
        INSERT INTO household (name) VALUES (${name})
        ON CONFLICT (singleton) DO NOTHING RETURNING id
      `);
      const id = household.rows[0]?.id;
      if (!id) return undefined;
      return (await tx.execute<Actor>(sql`
        INSERT INTO parent_account (household_id, username, password_hash) VALUES (${id}, ${username}, ${hash})
        RETURNING id AS "parentId", household_id AS "householdId"
      `)).rows[0];
    }),
    async findParent(username) {
      return (await db.execute<Actor & { passwordHash: string }>(sql`
        SELECT id AS "parentId", household_id AS "householdId", password_hash AS "passwordHash"
        FROM parent_account WHERE username = ${username}
      `)).rows[0];
    },
    async createInvite(actor, digest, expires) {
      await db.execute(sql`
        INSERT INTO parent_invitation (digest, household_id, expires_at)
        VALUES (${digest}, ${actor.householdId}, ${expires.toISOString()})
      `);
    },
    async redeemInvite(digest, username, hash) {
      try {
        return await db.transaction(async (tx) => {
          const invite = await tx.execute<{ householdId: string }>(sql`
            DELETE FROM parent_invitation WHERE digest = ${digest} AND expires_at > now()
            RETURNING household_id AS "householdId"
          `);
          const id = invite.rows[0]?.householdId;
          if (!id) return undefined;
          const account = await tx.execute<Actor>(sql`
            INSERT INTO parent_account (household_id, username, password_hash) VALUES (${id}, ${username}, ${hash})
            ON CONFLICT (username) DO NOTHING RETURNING id AS "parentId", household_id AS "householdId"
          `);
          if (!account.rows[0]) tx.rollback();
          return account.rows[0];
        });
      } catch (error) {
        if (error instanceof Error && error.name === 'DrizzleError' && error.message === 'Rollback') return undefined;
        throw error;
      }
    },
    async createSession(actor, digest, expires) {
      await db.execute(sql`
        INSERT INTO parent_session (digest, household_id, parent_id, expires_at)
        VALUES (${digest}, ${actor.householdId}, ${actor.parentId}, ${expires.toISOString()})
      `);
    },
    async findActor(digest) {
      return (await db.execute<Actor>(sql`
        SELECT parent_id AS "parentId", household_id AS "householdId" FROM parent_session
        WHERE digest = ${digest} AND expires_at > now()
      `)).rows[0];
    },
    async revokeSession(actor, digest) {
      await db.execute(sql`DELETE FROM parent_session WHERE digest = ${digest} AND parent_id = ${actor.parentId} AND household_id = ${actor.householdId}`);
    },
    async listLearners(actor) {
      return (await db.execute<Learner>(sql`
        SELECT id, display_name AS "displayName" FROM learner WHERE household_id = ${actor.householdId}
        ORDER BY created_at, id
      `)).rows;
    },
    async createLearner(actor, name) {
      const result = await db.execute<Learner>(sql`
        INSERT INTO learner (household_id, display_name) VALUES (${actor.householdId}, ${name})
        RETURNING id, display_name AS "displayName"
      `);
      const learner = result.rows[0];
      if (!learner) throw new Error('Learner insert returned no record');
      return learner;
    },
  };
}
