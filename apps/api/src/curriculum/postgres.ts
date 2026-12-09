import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { ProgramRevision, ProgramStore } from './application.js';

export function programStore(pool: Pool): ProgramStore {
  const db = drizzle(pool);
  return {
    async read(actor, learnerId) {
      const result = await db.execute<{
        activeRevisionId: string | null; revision: ProgramRevision | null;
      }>(sql`
        SELECT p.active_revision_id AS "activeRevisionId",
          CASE WHEN r.id IS NOT NULL THEN jsonb_build_object(
            'id', r.id, 'createdAt', to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'plan', r.body
          ) END AS revision
        FROM learner l
        LEFT JOIN learning_program p ON p.learner_id = l.id AND p.household_id = l.household_id AND p.academic_year = 2027
        LEFT JOIN learning_program_revision r ON r.program_id = p.id
        WHERE l.id = ${learnerId} AND l.household_id = ${actor.householdId}
        ORDER BY (r.id = p.latest_revision_id) DESC, r.created_at DESC, r.id DESC
      `);
      const first = result.rows[0];
      return first && {
        activeRevisionId: first.activeRevisionId,
        history: result.rows.flatMap(({ revision }) => revision ? [revision] : []),
      };
    },
    save: (actor, learnerId, plan, expectedRevision) => db.transaction(async (tx) => {
      await tx.execute(sql`
        INSERT INTO learning_program (household_id, learner_id, academic_year)
        SELECT household_id, id, 2027 FROM learner WHERE id = ${learnerId} AND household_id = ${actor.householdId}
        ON CONFLICT (household_id, learner_id, academic_year) DO NOTHING
      `);
      const selected = await tx.execute<{ id: string; latest: string | null }>(sql`
        SELECT id, latest_revision_id AS latest FROM learning_program
        WHERE learner_id = ${learnerId} AND household_id = ${actor.householdId} AND academic_year = 2027
        FOR UPDATE
      `);
      const program = selected.rows[0];
      if (!program) return 'not_found';
      if (program.latest !== (expectedRevision ?? null)) return 'conflict';
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO learning_program_revision (program_id, body) VALUES (${program.id}, ${JSON.stringify(plan)}::jsonb)
        RETURNING id
      `);
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error('Program revision was not created');
      await tx.execute(sql`UPDATE learning_program SET latest_revision_id = ${id} WHERE id = ${program.id}`);
      return 'saved';
    }),
    async activate(actor, learnerId, revisionId) {
      const updated = await db.execute(sql`
        UPDATE learning_program SET active_revision_id = ${revisionId}
        WHERE learner_id = ${learnerId} AND household_id = ${actor.householdId}
          AND academic_year = 2027 AND latest_revision_id = ${revisionId}
      `);
      return updated.rowCount === 1 ? 'saved' : 'conflict';
    },
  };
}
