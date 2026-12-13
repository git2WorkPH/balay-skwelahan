import { PairDevice } from './pairing.js';
import { pairingStore } from './pairing-store.js';
import { developmentDatabase, seedDevelopment } from './development.js';
import { Synchronise } from "./sync/application.js";
import { syncStore } from "./sync/postgres.js";
import { registrationChecklist } from "./curriculum/registry.js";
import { reports } from "./reports/application.js";
import { readSnapshot } from "./reports/postgres.js";
import { Portfolio } from "./portfolio/application.js";
import { portfolioStore } from "./portfolio/postgres.js";
import { localMedia } from "./portfolio/media.js";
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
import { ResourceApplication } from "./resources/application.js";
import { curatedProvider } from "./resources/catalogue.js";
import { resourceStore } from "./resources/postgres.js";
import { security } from "./security.js";

import { diagnostic, runtime, type StartupStage } from "./startup.js";

let stage: StartupStage = "configuration";
async function start() {
  const demo = developmentDatabase(process.env);
  const { connectionString, file } = demo ? {connectionString:demo,file:''} : runtime(process.env);
  stage = "setup";
  const setupCode = demo ? security.newToken() : invitationCode.parse(
    (await readFile(file, "utf8")).trim(),
  );
  stage = "database";
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 10000 });
  // Confirm the migrated schema is available without querying household data.
  await pool.query(`
    SELECT 1 FROM household, private_resource, portfolio_entry, sync_receipt
    LIMIT 0
  `);
  stage = "routes";
  const store = postgresStore(pool);
  const curriculum = new CurriculumApplication(programStore(pool));
  const issueDemo = demo ? await seedDevelopment(store,security,curriculum) : undefined;
  const app = await buildHttp(
    new HouseholdApplication(store, security, setupCode),
    await security.hash(security.newToken()),
    curriculum,
    new PlannerApplication(plannerStore(pool)),
    new ResourceApplication(curatedProvider, resourceStore(pool)),
    new Portfolio(portfolioStore(pool), localMedia()),
    reports(readSnapshot(pool)),
    new Synchronise(
      syncStore(pool),
      registrationChecklist("2027-01-01", "renewal").items.map(
        (i) => i.title + " — " + i.detail + " " + i.source,
      ),
    ),
    issueDemo,
    demo ? undefined : new PairDevice(pairingStore(pool,store),security),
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
  console.error("Skwelahan-Balay API startup failed.", diagnostic(stage, error));
  process.exit(1);
});
