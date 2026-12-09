import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Credentials } from './application.js';

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const equals = (left: string, right: string) =>
  timingSafeEqual(Buffer.from(digest(left), 'hex'), Buffer.from(digest(right), 'hex'));

export const security: Credentials = {
  newToken: () => randomBytes(32).toString('hex'),
  digest,
  equals,
  async hash(password) {
    const salt = randomBytes(16).toString('hex');
    const key = await derive(password, salt);
    return salt + ':' + key.toString('hex');
  },
  async verify(password, stored) {
    const [salt, key] = stored.split(':');
    if (!salt || !key || !/^[a-f0-9]{128}$/.test(key)) return false;
    return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'));
  },
};
