import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base = 'https://127.0.0.1:8443';
const parent = { username: 'planner_parent', password: 'synthetic-planner-password' };
const code = (await readFile(process.env.LOCAL_SETUP_CODE_FILE, 'utf8')).trim();

async function request(path, status, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  assert.equal(response.status, status, path);
  const text = await response.text();
  return text && JSON.parse(text);
}

const week = '/v1/planner?from=2027-10-01&to=2027-10-15';
if (process.argv.includes('--after-restart')) {
  const { token } = await request('/v1/sessions', 200, { method: 'POST', body: parent });
  const calendar = await request(week, 200, { token });
  assert.equal(calendar.occurrences.length, 2);
  assert.equal(calendar.occurrences[0].scheduleHistory.length, 1);
  assert.equal(calendar.occurrences[0].participants.filter(({ state }) => state === 'completed').length, 1);
  assert.equal(calendar.records.length, 2);
  console.log('Verified planner records and schedule history after restart.');
} else {
  const { token } = await request('/v1/setup', 201, { method: 'POST', body: { ...parent, householdName: 'Synthetic planner', code } });
  const [a, b] = await Promise.all(['Learner A', 'Learner B'].map((displayName) =>
    request('/v1/learners', 201, { method: 'POST', token, body: { displayName } }),
  ));
  const programPath = '/v1/learners/' + a.id + '/program';
  await request(programPath + '/revisions', 201, { method: 'POST', token, body: { yearLevel: 0, weeks: [3, 3, 3, 3] } });
  const program = await request(programPath, 200, { token });
  const lesson = { requestId: randomUUID(), title: 'Shared reading', subject: 'English', date: '2027-10-01', time: '09:30',
    minutes: 20, learners: [a.id, b.id], repeatWeeks: 2, programRevisionId: program.history[0].id };
  await request(week, 401);
  await request('/v1/occurrences', 404, { method: 'POST', token, body: { ...lesson, learners: [a.id, randomUUID()] } });
  await request('/v1/occurrences', 201, { method: 'POST', token, body: lesson });
  await request('/v1/occurrences', 201, { method: 'POST', token, body: { ...lesson, learners: [b.id.toUpperCase(), a.id.toUpperCase()] } });
  await request('/v1/occurrences', 409, { method: 'POST', token, body: { ...lesson, title: 'Different title' } });
  const before = await request(week, 200, { token });
  assert.deepEqual(before.occurrences.map(({ date }) => date), ['2027-10-01', '2027-10-08']);
  const [first, second] = before.occurrences;
  const move = { date: '2027-10-02', time: null, expectedRevision: first.revision };
  await request('/v1/occurrences/' + first.id + '/reschedule', 204, { method: 'POST', token, body: move });
  await request('/v1/occurrences/' + first.id + '/reschedule', 409, { method: 'POST', token, body: move });
  await request('/v1/occurrences/' + second.id + '/cancel', 204, { method: 'POST', token, body: { expectedRevision: second.revision } });
  const moved = (await request(week, 200, { token })).occurrences[0];
  assert.equal(moved.scheduleHistory[0].previousDate, '2027-10-01');
  const participation = moved.participants.find(({ learnerId }) => learnerId === a.id);
  const completion = { state: 'completed', actualDate: '2027-10-02', actualMinutes: 18,
    expectedRevision: participation.revision, expectedOccurrenceRevision: moved.revision };
  await request('/v1/participations/' + participation.id + '/state', 409, { method: 'POST', token, body: { ...completion, expectedOccurrenceRevision: first.revision } });
  await request('/v1/participations/' + participation.id + '/state', 204, { method: 'POST', token, body: completion });
  await request('/v1/occurrences/' + first.id + '/reschedule', 409, { method: 'POST', token, body: { ...move, date: '2027-10-03', expectedRevision: moved.revision } });
  const observation = { id: randomUUID(), learnerId: a.id, participationId: participation.id, date: '2027-10-02',
    kind: 'observation', title: 'Retold the beginning' };
  await request('/v1/learning-records', 404, { method: 'POST', token, body: { ...observation, learnerId: b.id } });
  await request('/v1/learning-records', 201, { method: 'POST', token, body: observation });
  await request('/v1/learning-records', 201, { method: 'POST', token, body: { ...observation, learnerId: a.id.toUpperCase() } });
  await request('/v1/learning-records', 409, { method: 'POST', token, body: { ...observation, title: 'Different note' } });
  await request('/v1/learning-records', 201, { method: 'POST', token, body: {
    id: randomUUID(), learnerId: b.id, date: '2027-10-03', kind: 'activity', title: 'Measured a shelf',
  } });
  const result = await request(week, 200, { token });
  assert.equal(result.occurrences[0].participants.find(({ learnerId }) => learnerId === b.id).state, 'planned');
  assert.equal(result.occurrences[0].participants.find(({ learnerId }) => learnerId === a.id).actualMinutes, 18);
  assert.equal(result.occurrences[0].programRevisionId, program.history[0].id);
  assert.equal(result.occurrences[1].cancelled, true);
  assert.equal(result.records.length, 2);
  assert.equal((await request(week + '&learnerId=' + b.id, 200, { token })).records.length, 1);
  console.log('Verified recurring and shared lessons, independent completion, cancellation, learning records, retries, and schedule history.');
}
