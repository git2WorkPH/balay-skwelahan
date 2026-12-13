import { accessSync, constants } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [envFile = '.env', ...extra] = process.argv.slice(2);
if (!envFile || envFile.startsWith('-') || extra.length > 0) {
  console.error('Usage: pnpm migrate [path-to-env-file]');
  process.exit(2);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const dotenv = process.argv[2] ? resolve(envFile) : resolve(root, envFile);
try {
  accessSync(dotenv, constants.R_OK);
} catch {
  console.error('No readable dotenv file. Copy .env.example to .env or pass the path to an existing local file.');
  process.exit(2);
}

// Compose gives inherited variables priority over its dotenv file.
const env = { ...process.env };
for (const key of ['POSTGRES_PASSWORD', 'DATABASE_URL', 'APP_DATABASE_URL', 'LAN_BIND_ADDRESS', 'LOCAL_CERTS_DIR', 'LOCAL_SETUP_CODE_FILE']) {
  delete env[key];
}

const existing = spawnSync('docker', ['compose','--env-file',dotenv,'ps','-aq','db'], {cwd:root,env,encoding:'utf8'});
if (existing.status !== 0) {
  console.error('Cannot inspect database service. Check Docker Desktop and Compose configuration.');
  process.exit(1);
}
const running = spawnSync('docker', ['compose','--env-file',dotenv,'ps','-q','db'], {cwd:root,env,encoding:'utf8'});
if (existing.stdout.trim() && !running.stdout.trim()) {
  console.error('Start the existing database service before migrating.');
  process.exit(1);
}
const result = spawnSync('docker', [
  'compose', '--env-file', dotenv, 'run', ...(existing.stdout.trim() ? ['--no-deps'] : []), '--build', '--rm', 'migrate',
], { cwd: root, env, stdio: 'inherit' });

if (result.error) console.error('Could not start Docker Compose. Check that Docker is installed and running.');
process.exitCode = result.status ?? 1;
