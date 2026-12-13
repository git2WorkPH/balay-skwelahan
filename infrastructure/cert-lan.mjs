import { execFileSync } from 'node:child_process';
import { randomBytes, X509Certificate } from 'node:crypto';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const secrets = resolve(root, 'local-secrets');

function openssl(directory, args) {
  try {
    execFileSync('openssl', args, { cwd: directory, stdio: 'pipe' });
  } catch {
    throw new Error('OpenSSL could not generate or verify the certificate.');
  }
}

function issue(env, namedDirectory) {
  const address = env.LAN_BIND_ADDRESS;
  if (!isIPv4(address) || !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) {
    throw new Error('Set LAN_BIND_ADDRESS in .env to a private or loopback IPv4 address.');
  }

  const configured = resolve(root, env.LOCAL_CERTS_DIR || 'local-secrets/certs');
  const parent = dirname(configured);
  const withinSecrets = relative(secrets, configured);
  if (!withinSecrets || withinSecrets.startsWith('..') || isAbsolute(withinSecrets)) {
    throw new Error('Set LOCAL_CERTS_DIR to a directory under local-secrets.');
  }
  const output = namedDirectory ? resolve(parent, namedDirectory) : configured;
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (realpathSync(parent) !== resolve(realpathSync(root), relative(root, parent))) {
    throw new Error('The certificate path must not use symbolic links.');
  }

  const stage = mkdtempSync(resolve(parent, '.cert-stage-'));
  const caKey = resolve(parent, 'ca.key');
  const caCert = resolve(parent, 'ca.crt');
  try {
    if (existsSync(output)) {
      throw new Error('The certificate directory exists. Use --new-directory NAME to create a sibling directory.');
    }
    const hasCA = [caKey, caCert].map((path) => existsSync(path));
    if (hasCA[0] !== hasCA[1] || (hasCA[0] && ![caKey, caCert].every((path) => lstatSync(path).isFile()))) {
      throw new Error('The local CA needs both regular files, ca.crt and ca.key.');
    }

    const signingKey = hasCA[0] ? caKey : resolve(stage, 'ca.key');
    const signingCert = hasCA[0] ? caCert : resolve(stage, 'ca.crt');
    if (!hasCA[0]) {
      writeFileSync(resolve(stage, 'ca.cnf'), [
        '[req]', 'distinguished_name = dn', 'x509_extensions = ca', 'prompt = no',
        '[dn]', 'CN = Skwelahan-Balay Local CA',
        '[ca]', 'basicConstraints = critical,CA:true,pathlen:0',
        'keyUsage = critical,keyCertSign,cRLSign', 'subjectKeyIdentifier = hash',
      ].join('\n') + '\n');
      openssl(stage, ['req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-sha256',
        '-days', '1825', '-config', 'ca.cnf', '-keyout', 'ca.key', '-out', 'ca.crt']);
    }

    mkdirSync(resolve(stage, 'server'), { mode: 0o700 });
    writeFileSync(resolve(stage, 'server.ext'), [
      'basicConstraints = critical,CA:false', 'keyUsage = critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage = serverAuth', 'subjectAltName = IP:' + address,
    ].join('\n') + '\n');
    openssl(stage, ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-subj', '/CN=Skwelahan-Balay',
      '-keyout', 'server/server.key', '-out', 'server.csr']);
    openssl(stage, ['x509', '-req', '-in', 'server.csr', '-CA', signingCert, '-CAkey', signingKey,
      '-set_serial', '0x01' + randomBytes(18).toString('hex'), '-sha256', '-days', '365',
      '-extfile', 'server.ext', '-out', 'server/server.crt']);
    openssl(stage, ['verify', '-purpose', 'sslserver', '-CAfile', signingCert, 'server/server.crt']);
    const leaf = new X509Certificate(readFileSync(resolve(stage, 'server/server.crt')));
    if (!leaf.checkIP(address)) throw new Error('The server certificate does not match LAN_BIND_ADDRESS.');

    if (!hasCA[0]) {
      // Exclusive links prevent concurrent runs from replacing a CA.
      linkSync(signingKey, caKey);
      try {
        linkSync(signingCert, caCert);
      } catch (error) {
        rmSync(caKey);
        throw error;
      }
    }
    // A complete server pair is published together.
    renameSync(resolve(stage, 'server'), output);
    return { reusedCA: hasCA[0], namedDirectory };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

try {
  const args = process.argv.slice(2);
  const namedDirectory = args[1];
  if (args.length && (args.length !== 2 || args[0] !== '--new-directory' ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(namedDirectory) || basename(namedDirectory) !== namedDirectory)) {
    throw new Error('Usage: pnpm cert:lan [--new-directory NAME]');
  }
  process.umask(0o077);
  let env;
  try {
    env = parseEnv(readFileSync(resolve(root, '.env'), 'utf8'));
  } catch {
    throw new Error('Create the root .env and set LAN_BIND_ADDRESS before generating certificates.');
  }
  const result = issue(env, namedDirectory);
  console.log(result.reusedCA ? 'Server certificate created using the existing local CA.' : 'Local CA and server certificate created.');
  if (result.namedDirectory) console.log('Set LOCAL_CERTS_DIR to the new sibling directory when ready to use the certificate.');
} catch (error) {
  // System errors may contain identifying file paths.
  console.error(error.code ? 'Could not write local certificates. Check directory permissions and file conflicts.' : error.message);
  process.exitCode = 1;
}
