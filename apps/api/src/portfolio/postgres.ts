import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { PortfolioStore } from './application.js';
import type { Target } from './domain.js';

const match = (t: Target) => sql`household_id=${t.household} AND learner_id=${t.learner} AND id=${t.id}`;
// Derive the selectable unit from the learner's immutable programme revision.
function options(household:string,learner:string) {
  return sql`SELECT concat(r.id,':',t.n,':',u.n) AS id,
    concat(r.body->>'academicYear',' • T',t.n,' • ',u.unit->>'title',' • ',u.unit->'mapping'->>'outcome') AS label,
    p.active_revision_id=r.id AS active
    FROM learning_program p JOIN learning_program_revision r ON r.program_id=p.id
    CROSS JOIN LATERAL jsonb_array_elements(r.body->'terms') WITH ORDINALITY t(term,n)
    CROSS JOIN LATERAL jsonb_array_elements(t.term->'units') WITH ORDINALITY u(unit,n)
    WHERE p.household_id=${household} AND p.learner_id=${learner}`;
}
export function portfolioStore(pool: Pool): PortfolioStore {
  const db = drizzle(pool);
  return {
    async units({household,learner}) {
      return (await db.execute(sql`SELECT id,label FROM (${options(household,learner)}) choices WHERE active ORDER BY id`)).rows;
    },
    async list({household,learner}) {
      return (await db.execute(sql`SELECT e.id,e.revision,e.content,choices.label AS "unitLabel",p.occurrence_id AS lesson,
        o.title AS "lessonTitle" FROM portfolio_entry e
        LEFT JOIN (${options(household,learner)}) choices ON choices.id=e.content->>'unit'
        LEFT JOIN lesson_participation p ON p.id=e.participation_id AND p.household_id=e.household_id AND p.learner_id=e.learner_id
        LEFT JOIN lesson_occurrence o ON o.id=p.occurrence_id AND o.household_id=e.household_id
        WHERE e.household_id=${household} AND e.learner_id=${learner}
        ORDER BY e.content->>'date' DESC,e.created_at DESC`)).rows;
    },
    async exists(t) {
      return (await db.execute(sql`SELECT 1 FROM portfolio_entry WHERE ${match(t)}`)).rowCount === 1;
    },
    async save({household,learner},{lesson,...content},previous) {
      if (content.unit) {
        const valid = await db.execute(sql`SELECT 1 FROM (${options(household,learner)}) choices WHERE id=${content.unit}`);
        if (!valid.rowCount) return false;
      }
      const source = sql`SELECT l.household_id,l.id AS learner,p.id AS participation FROM learner l
        LEFT JOIN lesson_participation p ON p.household_id=l.household_id AND p.learner_id=l.id AND p.occurrence_id=${lesson ?? null}
        WHERE l.household_id=${household} AND l.id=${learner} AND (${!lesson} OR p.id IS NOT NULL)`;
      const body = JSON.stringify(content);
      const query = previous ? sql`UPDATE portfolio_entry e SET content=${body}::jsonb,
        revision=e.revision+1, participation_id=s.participation FROM (${source}) s
        WHERE e.household_id=s.household_id AND e.learner_id=s.learner AND e.id=${previous.id} AND e.revision=${previous.revision}`
        : sql`INSERT INTO portfolio_entry(household_id,learner_id,participation_id,content)
          SELECT household_id,learner,participation,${body}::jsonb FROM (${source}) s`;
      return (await db.execute(query)).rowCount === 1;
    },
    async remove(t,revision) {
      return (await db.execute(sql`DELETE FROM portfolio_entry WHERE ${match(t)} AND revision=${revision}`)).rowCount === 1;
    },
  };
}
