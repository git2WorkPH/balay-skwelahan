import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base = 'https://127.0.0.1:8443';
const parent = { username: 'curriculum_parent', password: 'synthetic-curriculum-password' };
const code = (await readFile(process.env.LOCAL_SETUP_CODE_FILE, 'utf8')).trim();

async function request(path, status, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  if (status === null) return response.status;
  assert.equal(response.status, status, path);
  const text = await response.text();
  return text && JSON.parse(text);
}

if (process.argv.includes('--after-restart')) {
  const { token } = await request('/v1/sessions', 200, { method: 'POST', body: parent });
  const [learner] = await request('/v1/learners', 200, { token });
  const program = await request('/v1/learners/' + learner.id + '/program', 200, { token });
  assert.equal(program.history.length, 2);
  assert.equal(program.activeRevisionId, program.history[1].id);
  console.log('Verified program history and active revision after restart.');
} else {
  const { token } = await request('/v1/setup', 201, { method: 'POST', body: { ...parent, householdName: 'Synthetic curriculum', code } });
  const catalogue = await request('/v1/curriculum/catalogue', 200, { token });
  assert.equal(catalogue.primaryYears.length, 7);
  assert.equal(Object.keys(catalogue.roadmaps).length, 5);
  assert.equal((await request('/v1/registration/checklist?applicationDate=2026-12-31&kind=initial', 200, { token })).release, 'NSW-G26');
  assert.equal((await request('/v1/registration/checklist?applicationDate=2027-01-01&kind=renewal', 200, { token })).release, 'NSW-R27-v1');
  await request('/v1/registration/checklist?applicationDate=2027-02-30&kind=initial', 400, { token });
  const learner = await request('/v1/learners', 201, { method: 'POST', token, body: { displayName: 'Learner A' } });
  const path = '/v1/learners/' + learner.id + '/program';
  await request(path, 401);
  await request('/v1/learners/' + randomUUID() + '/program', 404, { token });
  assert.deepEqual((await request(path, 200, { token })).history, []);
  const settings = { yearLevel: 0, weeks: [10, 10, 10, 10] };
  await request(path + '/revisions', 201, { method: 'POST', token, body: settings });
  await request(path + '/revisions', 409, { method: 'POST', token, body: settings });
  const initial = await request(path, 200, { token });
  const active = initial.history[0].id;
  await request(path + '/activation', 204, { method: 'POST', token, body: { revisionId: active } });
  const requests = await Promise.all([
    request(path + '/revisions', null, { method: 'POST', token, body: { ...settings, yearLevel: 3, expectedRevision: active } }),
    request(path + '/revisions', null, { method: 'POST', token, body: { ...settings, yearLevel: 3, expectedRevision: active } }),
  ]);
  assert.deepEqual(requests.sort(), [201, 409]);
  const updated = await request(path, 200, { token });
  assert.equal(updated.history.length, 2);
  assert.deepEqual(updated.history[1], initial.history[0]);
  assert.equal(updated.history[0].plan.settings.yearLevel, 3);
  assert.equal(updated.activeRevisionId, active);
  await request(path + '/activation', 409, { method: 'POST', token, body: { revisionId: active } });
  console.log('Verified curriculum catalogue, registration boundaries, program ownership, concurrent revisions and active history.');
}
