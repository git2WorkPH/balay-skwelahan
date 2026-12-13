import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// The isolated harness tests Fastify directly. Local Compose still verifies HTTPS.
const base = process.argv.includes('--isolated-api') ? 'http://127.0.0.1:3000' : 'https://127.0.0.1:8443';
const parent = { username: 'resource_parent', password: 'synthetic-resource-password' };
const code = (await readFile(process.env.LOCAL_SETUP_CODE_FILE, 'utf8')).trim();
const fraction = '70100000-11eb-4aa0-8d3c-000000000002';

async function request(path, status, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  assert.equal(response.status, status, path);
  const text = await response.text();
  return text && JSON.parse(text);
}

if (process.argv.includes('--after-restart')) {
  const { token } = await request('/v1/sessions', 200, { method: 'POST', body: parent });
  const [saved] = await request('/v1/resources?saved=true', 200, { token });
  assert.equal(saved.id, fraction);
  assert.equal(saved.bookmark.rating, 4);
  assert.ok(saved.brokenLinkReportedAt);
  const [lesson] = (await request('/v1/planner?from=2027-02-01&to=2027-02-01', 200, { token })).occurrences;
  assert.equal((await request('/v1/occurrences/' + lesson.id + '/resources', 200, { token }))[0].id, fraction);
  console.log('Verified bookmarked resources, flags and lesson links after restart.');
} else {
  const { token } = await request('/v1/setup', 201, { method: 'POST', body: { ...parent, householdName: 'Synthetic resources', code } });
  await request('/v1/resources', 401);
  const [match] = await request('/v1/resources?q=fractions&stage=Stage%202&cost=free', 200, { token });
  assert.equal(match.id, fraction);
  assert.ok(match.reasons.includes('Verified free'));
  const found = await request('/v1/resources?subject=Mathematics&objective=compare%20fractions', 200, { token });
  assert.equal(found[0].id, fraction);
  assert.equal(found[0].url, 'https://phet.colorado.edu/en/simulations/fractions-intro');
  const manual = { id: randomUUID(), title: 'Parent link', provider: 'Example provider', url: 'https://example.org/lesson',
    subject: 'English', kind: 'teaching_guide' };
  await request('/v1/resources', 400, { method: 'POST', token, body: { ...manual, url: 'https://example.org/?learner=synthetic' } });
  await request('/v1/resources', 400, { method: 'POST', token, body: { ...manual, url: 'https://127.0.0.1/' } });
  await request('/v1/resources', 201, { method: 'POST', token, body: manual });
  await request('/v1/resources', 201, { method: 'POST', token, body: manual });
  const [added] = await request('/v1/resources?q=Parent%20link', 200, { token });
  assert.equal(added.status, 'unverified');
  assert.equal((await request('/v1/resources?q=Parent%20link', 200, { token })).length, 1);
  const bookmark = { favourite: true, notes: 'Synthetic local note', rating: 4, expectedRevision: 0 };
  await request('/v1/resources/' + fraction + '/bookmark', 204, { method: 'PUT', token, body: bookmark });
  await request('/v1/resources/' + fraction + '/bookmark', 409, { method: 'PUT', token, body: bookmark });
  await request('/v1/resources/' + fraction + '/broken-link', 204, { method: 'PUT', token });
  const learner = await request('/v1/learners', 201, { method: 'POST', token, body: { displayName: 'Learner A' } });
  await request('/v1/occurrences', 201, { method: 'POST', token, body: {
    requestId: randomUUID(), title: 'Fractions', subject: 'Mathematics', date: '2027-02-01', time: null, minutes: 20, learners: [learner.id],
  } });
  const [lesson] = (await request('/v1/planner?from=2027-02-01&to=2027-02-01', 200, { token })).occurrences;
  const path = '/v1/occurrences/' + lesson.id + '/resources';
  await request(path, 401);
  await request('/v1/occurrences/' + randomUUID() + '/resources/' + fraction, 404, { method: 'PUT', token });
  await request(path + '/' + randomUUID(), 404, { method: 'PUT', token });
  for (const id of [fraction, manual.id, fraction]) await request(path + '/' + id, 204, { method: 'PUT', token });
  assert.equal((await request(path, 200, { token })).length, 2);
  await request(path + '/' + manual.id, 204, { method: 'DELETE', token });
  assert.equal((await request(path, 200, { token })).length, 1);
  const programme = '/v1/learners/' + learner.id + '/program';
  await request(programme + '/revisions', 201, { method: 'POST', token, body: { yearLevel: 3, weeks: [10, 10, 10, 10] } });
  const revision = (await request(programme, 200, { token })).history[0].id;
  const revisionPath = '/v1/program-revisions/' + revision + '/resources';
  await request(revisionPath + '/' + fraction, 204, { method: 'PUT', token });
  assert.equal((await request(revisionPath, 200, { token }))[0].id, fraction);
  await request('/v1/program-revisions/' + randomUUID() + '/resources/' + fraction, 404, { method: 'PUT', token });
  console.log('Verified resource search and ranking, public URL validation, bookmarks, private reports and lesson links.');
}
