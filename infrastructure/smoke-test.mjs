import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const url = 'https://127.0.0.1:8443';
const code = (await readFile(process.env.LOCAL_SETUP_CODE_FILE, 'utf8')).trim();

async function request(path, status, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
  assert.equal(response.status, status, path);
  if (status !== 204) return response.json();
}

const parent = { username: 'parent_a', password: 'synthetic-phase-one-password' };
if (process.argv.includes('--after-restart')) {
  const session = await request('/v1/sessions', 200, { method: 'POST', body: parent });
  assert.deepEqual((await request('/v1/learners', 200, { token: session.token })).map((learner) => learner.displayName), ['Learner A', 'Learner B']);
  console.log('Verified profiles after restart.');
} else {
  assert.equal((await request('/healthz', 200)).status, 'ok');
  assert.ok((await request('/openapi.json', 200)).paths['/v1/learners']);
  await request('/v1/learners', 401);
  const setup = { ...parent, householdName: 'Synthetic household', code };
  await request('/v1/setup', 403, { method: 'POST', body: { ...setup, code: 'a'.repeat(64) } });
  const first = await request('/v1/setup', 201, { method: 'POST', body: setup });
  await request('/v1/setup', 403, { method: 'POST', body: setup });
  await request('/v1/learners', 400, { method: 'POST', token: first.token, body: { displayName: 'Learner A', extra: 'unexpected' } });
  for (const displayName of ['Learner A', 'Learner B']) {
    await request('/v1/learners', 201, { method: 'POST', token: first.token, body: { displayName } });
  }
  const invitation = await request('/v1/invitations', 201, { method: 'POST', token: first.token });
  const redemption = { ...parent, username: 'parent_b', code: invitation.code };
  await request('/v1/invitations/redeem', 403, { method: 'POST', body: { ...redemption, username: parent.username } });
  const second = await request('/v1/invitations/redeem', 201, { method: 'POST', body: redemption });
  await request('/v1/invitations/redeem', 403, { method: 'POST', body: redemption });
  assert.equal((await request('/v1/learners', 200, { token: second.token })).length, 2);
  await request('/v1/sessions/current', 204, { method: 'DELETE', token: second.token });
  await request('/v1/learners', 401, { token: second.token });
  console.log('Verified HTTPS, setup, invitations, profiles, validation and session revocation.');
}
