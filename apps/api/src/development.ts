import type { HouseholdStore, Credentials } from './application.js';
import type { CurriculumApplication } from './curriculum/application.js';
import { planInput } from './curriculum/plan.js';

// A flag alone can never unlock a configured household database.
export function developmentDatabase(env: NodeJS.ProcessEnv) {
  if (env.DEVELOPMENT_MODE !== 'true') return undefined;
  const password = env.DEMO_PASSWORD;
  if (env.NODE_ENV !== 'development' || env.DATABASE_URL || env.APP_DATABASE_URL ||
      env.SETUP_CODE_FILE || !password || !/^[a-f0-9]{64}$/.test(password)) {
    throw new Error('Unsafe development configuration');
  }
  return 'postgresql://homelearn_app:' + password + '@demo-db/skwelahan_demo';
}

export async function seedDevelopment(store: HouseholdStore, security: Credentials, curriculum: Pick<CurriculumApplication,'save'>) {
  const actor = await store.bootstrap('Practice household', 'practice_parent', await security.hash(security.newToken()));
  if (!actor) throw new Error('Development requires a fresh database');
  for (const [name,yearLevel] of [['Sample A • Kindergarten',0],['Sample B • Year 3',3]] as const) {
    const learner = await store.createLearner(actor,name);
    const settings = planInput.parse({yearLevel,weeks:[10,10,10,10]});
    if (await curriculum.save(actor,learner.id,settings) !== 'saved') throw new Error('Sample programme failed');
  }
  return async () => {
    const token = security.newToken();
    const expiresAt = new Date(Date.now()+60*60*1000);
    await store.createSession(actor,security.digest(token),expiresAt);
    return {token,expiresAt:expiresAt.toISOString()};
  };
}
