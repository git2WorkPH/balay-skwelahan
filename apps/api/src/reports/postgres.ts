import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { ReadSnapshot } from './application.js';
import type { Snapshot } from './domain.js';

export function readSnapshot(pool: Pool): ReadSnapshot {
  const db = drizzle(pool);
  return async (actor,learner,includeNotes) => {
    const result = await db.execute<Snapshot>(sql`
      SELECT r.id AS revision, r.body->>'stage' AS stage, r.body->>'catalogueRelease' AS release,
        coalesce(r.body->'terms','[]'::jsonb) AS terms,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
          'unit',e.content->>'unit','date',e.content->>'date','level',e.content->>'level',
          'reviewed',e.content->'reviewed','include',e.content->'include',
          'note',CASE WHEN ${includeNotes} AND e.content @> '{"include":true,"reviewed":true}' THEN e.content->>'note' ELSE '' END,
          'delivered',lp.state='completed' AND lp.actual_date BETWEEN '2027-01-01' AND '2027-12-31')
          ORDER BY e.content->>'date' DESC,e.created_at DESC,e.id)
          FROM portfolio_entry e LEFT JOIN lesson_participation lp ON lp.id=e.participation_id
            AND lp.household_id=l.household_id AND lp.learner_id=l.id
          WHERE e.household_id=l.household_id AND e.learner_id=l.id
            AND e.content->>'date' BETWEEN '2027-01-01' AND '2027-12-31'),'[]'::jsonb) AS records,
        (SELECT count(*)::int FROM lesson_participation WHERE household_id=l.household_id AND learner_id=l.id
          AND state='completed' AND actual_date BETWEEN '2027-01-01' AND '2027-12-31') AS completed,
        (SELECT count(*)::int FROM learning_record WHERE household_id=l.household_id AND learner_id=l.id
          AND kind='activity' AND participation_id IS NULL AND record_date BETWEEN '2027-01-01' AND '2027-12-31') AS activities
      FROM learner l LEFT JOIN learning_program p ON p.household_id=l.household_id AND p.learner_id=l.id AND p.academic_year=2027
      LEFT JOIN learning_program_revision r ON r.program_id=p.id AND r.id=p.active_revision_id
      WHERE l.household_id=${actor.householdId} AND l.id=${learner}`);
    return result.rows[0];
  };
}
