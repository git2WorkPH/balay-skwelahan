import { PairDevice } from './pairing.js';
import { pairingStore } from './pairing-store.js';
import { runtime, diagnostic, type StartupStage } from './startup.js';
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

let stage: StartupStage = "configuration";
async function start() {
  const { connectionString, file } = runtime(process.env);
  stage = "setup";
  const setupCode = invitationCode.parse(
    (await readFile(file, "utf8")).trim(),
  );
  stage = "database";
  const pool = new pg.Pool({ connectionString });
  const store = postgresStore(pool);
  await pool.query("SELECT 1 FROM household LIMIT 1");
  stage = "routes";
  const app = await buildHttp(
    new HouseholdApplication(store, security, setupCode),
    await security.hash(security.newToken()),
    new CurriculumApplication(programStore(pool)),
    new PlannerApplication(plannerStore(pool)),
    new PairDevice(pairingStore(pool, store), security),
  );
  app.addHook("onClose", () => pool.end());
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void app.close().catch(() => {
        process.exitCode = 1;
      });
    });
  }
  stage = "listen";
  await app.listen({ host: "0.0.0.0", port: 3000 });
}

start().catch((error: unknown) => {
  console.error(
    "Skwelahan-Balay API startup failed. " + diagnostic(stage, error),
  );
  process.exit(1);
});
