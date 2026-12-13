import { createHash } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import type { SyncStore } from './application.js';
import type { Lesson,Snapshot } from './domain.js';

export function syncStore(pool:Pool):SyncStore {
  const db=drizzle(pool);
  return {
    async snapshot({householdId:h,parentId:owner}) {
      const learners=await db.execute<Snapshot['learners'][number]>(sql`
        SELECT l.id,l.display_name AS "displayName",ARRAY(
          SELECT concat('T',t.term->>'number',' • ',u.unit->>'subject',' • ',u.unit->>'title',' — ',u.unit->>'objective',' • ',u.unit->>'activity')
          FROM learning_program p JOIN learning_program_revision r ON r.id=p.active_revision_id AND r.program_id=p.id
          CROSS JOIN LATERAL jsonb_array_elements(r.body->'terms') t(term)
          CROSS JOIN LATERAL jsonb_array_elements(t.term->'units') u(unit)
          WHERE p.learner_id=l.id AND p.household_id=l.household_id AND p.academic_year=2027
        ) AS units FROM learner l WHERE household_id=${h} ORDER BY l.created_at,l.id`);
      const lessons=await db.execute<Lesson>(sql`
        SELECT p.id,p.learner_id AS learner,o.title,o.planned_date::text AS date,p.state,p.revision,o.revision AS "occurrenceRevision"
        FROM lesson_participation p JOIN lesson_occurrence o ON o.household_id=p.household_id AND o.id=p.occurrence_id
        WHERE p.household_id=${h} AND NOT o.cancelled AND o.planned_date BETWEEN '2027-01-01' AND '2027-12-31'
        ORDER BY o.planned_date,o.start_time,p.id`);
      return {owner,learners:learners.rows,lessons:lessons.rows};
    },
    async apply({householdId:h,parentId:p},c) {
      const hash=createHash('sha256').update(JSON.stringify(c)).digest('hex');
      return db.transaction(async tx=>{
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${c.id},0))`);
        const previous=await tx.execute<{fingerprint:string}>(sql`SELECT fingerprint FROM sync_receipt
          WHERE household_id=${h} AND parent_id=${p} AND operation_id=${c.id}`);
        if(previous.rows[0]) return previous.rows[0].fingerprint===hash;
        if(c.kind==='complete'){
          const locked=await tx.execute(sql`SELECT 1 FROM lesson_occurrence o JOIN lesson_participation lp
            ON lp.occurrence_id=o.id AND lp.household_id=o.household_id WHERE lp.id=${c.participation}
            AND lp.learner_id=${c.learner} AND o.household_id=${h} AND NOT o.cancelled AND o.revision=${c.occurrenceRevision} FOR UPDATE OF o`);
          if(!locked.rowCount)return false;
          const saved=await tx.execute(sql`UPDATE lesson_participation SET state='completed',actual_date=${c.date},revision=revision+1
            WHERE id=${c.participation} AND household_id=${h} AND learner_id=${c.learner} AND revision=${c.revision} AND state<>'completed'`);
          if(!saved.rowCount)return false;
        } else {
          const body={date:c.date,subject:c.subject,note:c.note,objective:'',level:c.level??null,reviewed:false,include:false};
          const saved=await tx.execute(sql`INSERT INTO portfolio_entry(household_id,learner_id,id,content)
            SELECT household_id,id,${c.id},${JSON.stringify(body)}::jsonb FROM learner
            WHERE household_id=${h} AND id=${c.learner} ON CONFLICT DO NOTHING`);
          if(!saved.rowCount)return false;
        }
        await tx.execute(sql`INSERT INTO sync_receipt VALUES(${h},${p},${c.id},${hash})`);
        return true;
      });
    },
  };
}
