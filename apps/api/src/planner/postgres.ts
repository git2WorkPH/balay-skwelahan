import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { LearningRecord, Occurrence, PlannerStore } from './application.js';

export function plannerStore(pool: Pool): PlannerStore {
  const db = drizzle(pool);

  return {
    async calendar(actor, query) {
      const learnerFilter = query.learnerId
        ? sql`AND EXISTS (SELECT 1 FROM lesson_participation p WHERE p.occurrence_id = o.id AND p.learner_id = ${query.learnerId})`
        : sql``;
      const [occurrences, records] = await Promise.all([
        db.execute<Occurrence>(sql`
          SELECT o.id, o.title, o.subject, o.instructions, o.planned_date::text AS date,
            to_char(o.start_time, 'HH24:MI') AS time, o.duration_minutes AS minutes,
            o.revision, o.cancelled, o.program_revision_id AS "programRevisionId",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object('id', p.id, 'learnerId', p.learner_id, 'state', p.state,
                'revision', p.revision, 'actualDate', p.actual_date, 'actualMinutes', p.actual_minutes) ORDER BY p.learner_id)
              FROM lesson_participation p WHERE p.occurrence_id = o.id
            ), '[]'::jsonb) AS participants,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object('previousDate', h.previous_date,
                'previousTime', to_char(h.previous_time, 'HH24:MI'), 'revision', h.revision) ORDER BY h.revision)
              FROM lesson_schedule_history h WHERE h.occurrence_id = o.id
            ), '[]'::jsonb) AS "scheduleHistory"
          FROM lesson_occurrence o
          WHERE o.household_id = ${actor.householdId} AND o.planned_date BETWEEN ${query.from} AND ${query.to}
          ${learnerFilter}
          ORDER BY o.planned_date, o.start_time NULLS LAST, o.id
        `),
        db.execute<LearningRecord>(sql`
          SELECT id, learner_id AS "learnerId", participation_id AS "participationId",
            record_date::text AS date, kind, title, note
          FROM learning_record
          WHERE household_id = ${actor.householdId} AND record_date BETWEEN ${query.from} AND ${query.to}
            ${query.learnerId ? sql`AND learner_id = ${query.learnerId}` : sql``}
          ORDER BY record_date, created_at, id
        `),
      ]);
      return { occurrences: occurrences.rows, records: records.rows };
    },
    create: (actor, input, dates) => db.transaction(async (tx) => {
      const learnerList = sql.join(input.learners.map((id) => sql`${id}`), sql`, `);
      const learners = await tx.execute(sql`
        SELECT id FROM learner WHERE household_id = ${actor.householdId} AND id IN (${learnerList})
      `);
      if (learners.rowCount !== input.learners.length) return 'not_found';
      if (input.programRevisionId) {
        const owned = await tx.execute(sql`
          SELECT r.id FROM learning_program_revision r
          JOIN learning_program p ON p.id = r.program_id
          WHERE r.id = ${input.programRevisionId} AND p.household_id = ${actor.householdId}
            AND p.learner_id IN (${learnerList})
        `);
        if (owned.rowCount !== 1) return 'not_found';
      }
      const body = JSON.stringify({ ...input, learners: [...input.learners].sort() });
      const receipt = await tx.execute(sql`
        INSERT INTO lesson_creation_receipt (household_id, request_id, request_body)
        VALUES (${actor.householdId}, ${input.requestId}, ${body}::jsonb)
        ON CONFLICT DO NOTHING
      `);
      if (!receipt.rowCount) {
        const same = await tx.execute(sql`
          SELECT 1 FROM lesson_creation_receipt
          WHERE household_id = ${actor.householdId} AND request_id = ${input.requestId} AND request_body = ${body}::jsonb
        `);
        return same.rowCount ? 'saved' : 'conflict';
      }
      for (const date of dates) {
        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO lesson_occurrence
            (household_id, title, subject, instructions, planned_date, start_time, duration_minutes, program_revision_id)
          VALUES (${actor.householdId}, ${input.title}, ${input.subject}, ${input.instructions},
            ${date}, ${input.time}, ${input.minutes}, ${input.programRevisionId ?? null})
          RETURNING id
        `);
        const id = inserted.rows[0]?.id;
        if (!id) throw new Error('Occurrence was not created');
        await tx.execute(sql`
          INSERT INTO lesson_participation (household_id, occurrence_id, learner_id)
          SELECT household_id, ${id}, id FROM learner
          WHERE household_id = ${actor.householdId} AND id IN (${learnerList})
        `);
      }
      return 'saved';
    }),
    reschedule: (actor, id, input) => db.transaction(async (tx) => {
      const result = await tx.execute<{ revision: number; cancelled: boolean; date: string; time: string | null }>(sql`
        SELECT revision, cancelled, planned_date::text AS date, to_char(start_time, 'HH24:MI') AS time
        FROM lesson_occurrence WHERE id = ${id} AND household_id = ${actor.householdId} FOR UPDATE
      `);
      const occurrence = result.rows[0];
      if (!occurrence) return 'not_found';
      if (occurrence.revision !== input.expectedRevision || occurrence.cancelled) return 'conflict';
      if (occurrence.date === input.date && occurrence.time === input.time) return 'saved';
      const started = await tx.execute(sql`
        SELECT 1 FROM lesson_participation WHERE occurrence_id = ${id} AND state IN ('completed', 'in_progress') LIMIT 1
      `);
      if (started.rowCount) return 'conflict';
      await tx.execute(sql`
        INSERT INTO lesson_schedule_history (household_id, occurrence_id, revision, previous_date, previous_time)
        VALUES (${actor.householdId}, ${id}, ${occurrence.revision}, ${occurrence.date}, ${occurrence.time})
      `);
      await tx.execute(sql`UPDATE lesson_occurrence SET planned_date = ${input.date}, start_time = ${input.time},
        revision = revision + 1 WHERE id = ${id}`);
      return 'saved';
    }),
    cancel: (actor, id, revision) => db.transaction(async (tx) => {
      const result = await tx.execute<{ revision: number; cancelled: boolean }>(sql`
        SELECT revision, cancelled FROM lesson_occurrence
        WHERE id = ${id} AND household_id = ${actor.householdId} FOR UPDATE
      `);
      const occurrence = result.rows[0];
      if (!occurrence) return 'not_found';
      if (occurrence.revision !== revision || occurrence.cancelled) return 'conflict';
      const started = await tx.execute(sql`
        SELECT 1 FROM lesson_participation WHERE occurrence_id = ${id} AND state IN ('completed', 'in_progress') LIMIT 1
      `);
      if (started.rowCount) return 'conflict';
      await tx.execute(sql`UPDATE lesson_occurrence SET cancelled = true, revision = revision + 1 WHERE id = ${id}`);
      return 'saved';
    }),
    recordParticipation: (actor, id, input) => db.transaction(async (tx) => {
      const occurrence = await tx.execute<{ cancelled: boolean; revision: number }>(sql`
        SELECT o.cancelled, o.revision FROM lesson_occurrence o JOIN lesson_participation p ON p.occurrence_id = o.id
        WHERE p.id = ${id} AND o.household_id = ${actor.householdId} FOR UPDATE OF o
      `);
      if (!occurrence.rows[0]) return 'not_found';
      if (occurrence.rows[0].cancelled || occurrence.rows[0].revision !== input.expectedOccurrenceRevision) return 'conflict';
      const updated = await tx.execute(sql`
        UPDATE lesson_participation
          SET state = ${input.state}, actual_date = ${input.actualDate}, actual_minutes = ${input.actualMinutes}, revision = revision + 1
          WHERE id = ${id} AND household_id = ${actor.householdId} AND revision = ${input.expectedRevision}
            AND state <> 'completed'
      `);
      return updated.rowCount === 1 ? 'saved' : 'conflict';
    }),
    async addRecord(actor, input) {
      const inserted = await db.execute(sql`
        INSERT INTO learning_record (id, household_id, learner_id, participation_id, record_date, kind, title, note)
        SELECT ${input.id}, l.household_id, l.id, ${input.participationId ?? null}, ${input.date}, ${input.kind}, ${input.title}, ${input.note}
        FROM learner l WHERE l.id = ${input.learnerId} AND l.household_id = ${actor.householdId}
        AND (${input.participationId ?? null}::uuid IS NULL OR EXISTS (
          SELECT 1 FROM lesson_participation p
          WHERE p.id = ${input.participationId ?? null} AND p.learner_id = l.id AND p.household_id = l.household_id
        ))
        ON CONFLICT (id) DO NOTHING
      `);
      if (inserted.rowCount === 1) return 'saved';
      const existing = await db.execute<LearningRecord>(sql`
        SELECT id, learner_id AS "learnerId", participation_id AS "participationId", record_date::text AS date, kind, title, note
        FROM learning_record WHERE id = ${input.id} AND household_id = ${actor.householdId}
      `);
      const saved = existing.rows[0];
      if (!saved) return 'not_found';
      return saved.learnerId === input.learnerId && saved.participationId === (input.participationId ?? null)
        && saved.date === input.date && saved.kind === input.kind && saved.title === input.title && saved.note === input.note
        ? 'saved' : 'conflict';
    },
  };
}
