import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { ResourceStore, ResourceTarget } from './application.js';
import type { Bookmark, Resource } from './domain.js';

function relation(target: ResourceTarget, householdId: string) {
  if (target.kind === 'lesson') {
    return {
      table: sql.identifier('lesson_resource'), key: sql.identifier('occurrence_id'),
      owner: sql`SELECT id, household_id FROM lesson_occurrence WHERE id = ${target.id} AND household_id = ${householdId}`,
    };
  }
  return {
    table: sql.identifier('program_resource'), key: sql.identifier('revision_id'),
    owner: sql`SELECT r.id, p.household_id FROM learning_program_revision r JOIN learning_program p ON p.id = r.program_id
      WHERE r.id = ${target.id} AND p.household_id = ${householdId}`,
  };
}

export function resourceStore(pool: Pool): ResourceStore {
  const db = drizzle(pool);
  return {
    async privateResources(actor) {
      const { rows } = await db.execute<{ body: Resource }>(sql`
        SELECT body FROM private_resource WHERE household_id = ${actor.householdId}
      `);
      return rows.map(({ body }) => body);
    },
    async privateResource(actor, id) {
      const { rows } = await db.execute<{ body: Resource }>(sql`
        SELECT body FROM private_resource WHERE household_id = ${actor.householdId} AND id = ${id}
      `);
      return rows[0]?.body;
    },
    async create(actor, resource) {
      const body = JSON.stringify(resource);
      const inserted = await db.execute(sql`
        INSERT INTO private_resource (household_id, id, body) VALUES (${actor.householdId}, ${resource.id}, ${body}::jsonb)
        ON CONFLICT DO NOTHING
      `);
      if (inserted.rowCount) return 'saved';
      const same = await db.execute(sql`
        SELECT 1 FROM private_resource WHERE household_id = ${actor.householdId} AND id = ${resource.id} AND body = ${body}::jsonb
      `);
      return same.rowCount ? 'saved' : 'conflict';
    },
    async metadata(actor) {
      const { rows } = await db.execute<{ resourceId: string; bookmark: Bookmark | null; brokenLinkReportedAt: string | null }>(sql`
        SELECT COALESCE(b.resource_id, r.resource_id) AS "resourceId",
          CASE WHEN b.resource_id IS NOT NULL THEN jsonb_build_object(
            'favourite', b.favourite, 'notes', b.notes, 'rating', b.rating, 'revision', b.revision
          ) END AS bookmark,
          r.reported_at::text AS "brokenLinkReportedAt"
        FROM (SELECT * FROM resource_bookmark WHERE household_id = ${actor.householdId}) b
        FULL JOIN (SELECT * FROM resource_link_report WHERE household_id = ${actor.householdId}) r
          ON b.resource_id = r.resource_id
      `);
      return rows.map(({ resourceId, bookmark, brokenLinkReportedAt }) => ({
        resourceId, bookmark: bookmark ?? undefined, brokenLinkReportedAt: brokenLinkReportedAt ?? undefined,
      }));
    },
    async bookmark(actor, id, input) {
      if (input.expectedRevision === 0) {
        const inserted = await db.execute(sql`
          INSERT INTO resource_bookmark (household_id, resource_id, favourite, notes, rating)
          VALUES (${actor.householdId}, ${id}, ${input.favourite}, ${input.notes}, ${input.rating}) ON CONFLICT DO NOTHING
        `);
        return inserted.rowCount ? 'saved' : 'conflict';
      }
      const updated = await db.execute(sql`
        UPDATE resource_bookmark SET favourite = ${input.favourite}, notes = ${input.notes}, rating = ${input.rating}, revision = revision + 1
        WHERE household_id = ${actor.householdId} AND resource_id = ${id} AND revision = ${input.expectedRevision}
      `);
      return updated.rowCount ? 'saved' : 'conflict';
    },
    async report(actor, id) {
      await db.execute(sql`
        INSERT INTO resource_link_report (household_id, resource_id) VALUES (${actor.householdId}, ${id}) ON CONFLICT DO NOTHING
      `);
      return 'saved';
    },
    async links(actor, target) {
      const { table, key, owner } = relation(target, actor.householdId);
      const { rows } = await db.execute<{ resourceId: string | null }>(sql`
        SELECT r.resource_id AS "resourceId" FROM (${owner}) own
        LEFT JOIN ${table} r ON r.${key} = own.id AND r.household_id = own.household_id
      `);
      return rows.length ? rows.flatMap(({ resourceId }) => resourceId ? [resourceId] : []) : undefined;
    },
    async attach(actor, target, resourceID) {
      const { table, key, owner } = relation(target, actor.householdId);
      const { rows } = await db.execute<{ owned: boolean }>(sql`
        WITH owner AS (${owner}), attached AS (
          INSERT INTO ${table} (household_id, ${key}, resource_id)
          SELECT household_id, id, ${resourceID} FROM owner ON CONFLICT DO NOTHING
        )
        SELECT EXISTS (SELECT 1 FROM owner) AS owned
      `);
      return rows[0]?.owned ? 'saved' : 'not_found';
    },
    async detach(actor, target, resourceID) {
      const { table, key, owner } = relation(target, actor.householdId);
      const { rows } = await db.execute<{ owned: boolean }>(sql`
        WITH owner AS (${owner}), detached AS (
          DELETE FROM ${table} WHERE household_id = ${actor.householdId} AND resource_id = ${resourceID}
            AND ${key} IN (SELECT id FROM owner)
        )
        SELECT EXISTS (SELECT 1 FROM owner) AS owned
      `);
      return rows[0]?.owned ? 'saved' : 'not_found';
    },
  };
}
