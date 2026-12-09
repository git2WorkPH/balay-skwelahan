import { readFile } from "node:fs/promises";
import pg from "pg";
import { invitationCode } from "./domain.js";
import { HouseholdApplication } from "./application.js";
import { buildHttp } from "./http.js";
import { postgresStore } from "./postgres.js";
import { CurriculumApplication } from "./curriculum/application.js";
import { programStore } from "./curriculum/postgres.js";
import { PlannerApplication } from "./planner/application.js";
import { plannerStore } from "./planner/postgres.js";
import { security } from "./security.js";

async function start() {
  const { DATABASE_URL, SETUP_CODE_FILE } = process.env;
  if (!DATABASE_URL || !SETUP_CODE_FILE)
    throw new Error("Missing runtime configuration");
  const setupCode = invitationCode.parse(
    (await readFile(SETUP_CODE_FILE, "utf8")).trim(),
  );
  const pool = new pg.Pool({ connectionString: DATABASE_URL });
  await pool.query("SELECT 1 FROM household LIMIT 1");
  const app = await buildHttp(
    new HouseholdApplication(postgresStore(pool), security, setupCode),
    await security.hash(security.newToken()),
    new CurriculumApplication(programStore(pool)),
    new PlannerApplication(plannerStore(pool)),
  );
  app.addHook("onClose", () => pool.end());
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void app.close().catch(() => {
        process.exitCode = 1;
      });
    });
  }
  await app.listen({ host: "0.0.0.0", port: 3000 });
}

start().catch(() => {
  console.error(
    "Skwelahan-Balay API startup failed. Check local configuration and database readiness.",
  );
  process.exit(1);
});
