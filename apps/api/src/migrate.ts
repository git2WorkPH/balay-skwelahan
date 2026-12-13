import { readFile } from "node:fs/promises";
import pg from "pg";
import { migrationDiagnostic } from "./migration-diagnostic.js";

async function migrate() {
  const { DATABASE_URL, APP_DATABASE_URL } = process.env;
  if (!DATABASE_URL || !APP_DATABASE_URL)
    throw new Error("Missing database configuration");
  const appUrl = new URL(APP_DATABASE_URL);
  const password = decodeURIComponent(appUrl.password);
  if (appUrl.username !== "homelearn_app" || !/^[a-f0-9]{64}$/.test(password)) {
    throw new Error("Invalid restricted role configuration");
  }

  const pool = new pg.Pool({ connectionString: DATABASE_URL });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(620490247)");
      await client.query(
        await readFile(
          new URL("../migrations/001-foundation.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query(
        await readFile(
          new URL("../migrations/002-curriculum.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query(
        await readFile(
          new URL("../migrations/003-planner.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query(
        await readFile(
          new URL("../migrations/004-resources.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query(await readFile(new URL("../migrations/005-portfolio.sql", import.meta.url), "utf8"));
      await client.query(await readFile(new URL("../migrations/006-sync.sql", import.meta.url), "utf8"));
      const role = await client.query(
        "SELECT 1 FROM pg_roles WHERE rolname = 'homelearn_app'",
      );
      if (role.rowCount === 0)
        await client.query("CREATE ROLE homelearn_app LOGIN");
      await client.query(
        `ALTER ROLE homelearn_app PASSWORD ${pg.escapeLiteral(password)}`,
      );
      await client.query(`
        REVOKE CREATE ON SCHEMA public FROM PUBLIC;
        GRANT USAGE ON SCHEMA public TO homelearn_app;
        GRANT SELECT, INSERT ON sync_receipt TO homelearn_app;
        GRANT SELECT, INSERT ON household, parent_account, learner TO homelearn_app;
        GRANT SELECT, INSERT, DELETE ON parent_invitation, parent_session TO homelearn_app;
        GRANT SELECT, INSERT, UPDATE ON learning_program TO homelearn_app;
        GRANT SELECT, INSERT ON learning_program_revision TO homelearn_app;
        GRANT SELECT, INSERT, UPDATE ON lesson_occurrence, lesson_participation TO homelearn_app;
        GRANT SELECT, INSERT ON lesson_schedule_history, learning_record, lesson_creation_receipt TO homelearn_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON portfolio_entry TO homelearn_app;
        GRANT SELECT, INSERT ON private_resource, resource_link_report TO homelearn_app;
        GRANT SELECT, INSERT, UPDATE ON resource_bookmark TO homelearn_app;
        GRANT SELECT, INSERT, DELETE ON lesson_resource, program_resource TO homelearn_app;
      `);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

migrate().catch((error: unknown) => {
  console.error("Database migration failed.", migrationDiagnostic(error));
  process.exitCode = 1;
});
