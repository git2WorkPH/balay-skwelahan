export type StartupStage = 'configuration' | 'setup' | 'database' | 'routes' | 'listen';

export function runtime(env: NodeJS.ProcessEnv) {
  const connectionString = env.DATABASE_URL;
  const file = env.SETUP_CODE_FILE;
  if (!connectionString || !file) throw new Error('configuration');
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.username !== 'homelearn_app' ||
      url.searchParams.has('user') || !['db','localhost','127.0.0.1'].includes(url.hostname)) {
    throw new Error('configuration');
  }
  return { connectionString, file };
}

// Only fixed messages are safe. Database and filesystem errors can embed credentials or paths.
export function diagnostic(stage: StartupStage, failure: unknown): string {
  const code = failure && typeof failure === 'object' && 'code' in failure ? failure.code : undefined;
  switch (stage) {
    case 'configuration': return 'Use pnpm start with Compose. Check APP_DATABASE_URL for the restricted homelearn_app role and SETUP_CODE_FILE.';
    case 'setup':
      if (code === 'ENOENT') return 'Setup code file missing. Check LOCAL_SETUP_CODE_FILE and the Compose secret mount.';
      if (code === 'EACCES') return 'Setup code file is not readable by the API container.';
      return 'Check that the setup code file contains exactly 64 lowercase hexadecimal characters.';
    case 'database':
      if (code === '28P01') return 'Database authentication failed. Check the restricted role and migration configuration.';
      if (code === '42P01') return 'Database schema missing. Run the approved migrations first.';
      if (code === '42501') return 'Restricted database role lacks permissions. Verify migration grants.';
      if (code === '3D000') return 'Database name does not match the PostgreSQL service.';
      return 'Database unreachable. Check the db service health and private Compose network.';
    case 'routes': return 'Could not initialise API routes. Check schema registration and build compatibility.';
    case 'listen': return code === 'EADDRINUSE' ? 'API port already in use.' : 'Could not open the API listener.';
  }
}
