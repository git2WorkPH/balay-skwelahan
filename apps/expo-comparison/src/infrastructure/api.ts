import { pinnedRequest,scanMac } from './mac-link';
import { fetch } from 'expo/fetch';
import { PortalError } from '../application/portal';
import type { Learner, LearningRecord, Occurrence, Participation, PlannerWeek, PortalAPI } from '../application/portal';
import { localAddress } from '../domain/local-address';

type JsonObject = Record<string, unknown>;
const object = (value: unknown): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value);

function learners(value: unknown): Learner[] {
  if (!Array.isArray(value)) throw new PortalError('invalid');
  return value.map((item: unknown) => {
    if (!object(item) || typeof item.id !== 'string' || typeof item.displayName !== 'string') throw new PortalError('invalid');
    return { id: item.id, displayName: item.displayName };
  });
}

function participant(value: unknown): Participation {
  if (!object(value) || typeof value.learnerId !== 'string') throw new PortalError('invalid');
  const { learnerId, state } = value;
  if (state !== 'planned' && state !== 'in_progress' && state !== 'completed' && state !== 'skipped') throw new PortalError('invalid');
  return { learnerId, state };
}

function occurrence(value: unknown): Occurrence {
  if (!object(value)) throw new PortalError('invalid');
  const { id, title, subject, date, time, minutes, cancelled, participants } = value;
  if (typeof id !== 'string' || typeof title !== 'string' || typeof subject !== 'string' || typeof date !== 'string'
    || (time !== null && typeof time !== 'string') || typeof minutes !== 'number'
    || typeof cancelled !== 'boolean' || !Array.isArray(participants)) throw new PortalError('invalid');
  return { id, title, subject, date, time, minutes, cancelled, participants: participants.map(participant) };
}

function record(value: unknown): LearningRecord {
  if (!object(value)) throw new PortalError('invalid');
  const { id, learnerId, date, title } = value;
  if (typeof id !== 'string' || typeof learnerId !== 'string' || typeof date !== 'string' || typeof title !== 'string') throw new PortalError('invalid');
  return { id, learnerId, date, title };
}

export async function request(origin: string, path: string, options: { method?: string; token?: string; body?: object } = {}): Promise<unknown> {
  if (localAddress(origin) !== origin) throw new PortalError('address');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers.Authorization = 'Bearer ' + options.token;
  if (options.body) headers['Content-Type'] = 'application/json';
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), path.endsWith("/media") ? 75000 : 12000);
  try {
    const response = await pinnedRequest(origin,path,options.method??'GET',options.token??'',options.body?JSON.stringify(options.body):'') ?? await fetch(origin + path, {
      method: options.method, headers, credentials: 'omit', redirect: 'error',
      body: options.body ? JSON.stringify(options.body) : undefined, signal: abort.signal,
    });
    if (response.status === 401) throw new PortalError('unauthorised');
    if (response.status === 409) throw new PortalError('conflict');
    if (!response.ok) throw new PortalError('invalid');
    if (response.status === 204 || (options.method === 'POST' && response.status === 201)) return undefined;
    return await response.json() as unknown;
  } catch (error) {
    if (error instanceof PortalError) throw error;
    throw new PortalError('connection');
  } finally { clearTimeout(timeout); }
}

export const localAPI: PortalAPI = {
  pair:scanMac,
  async check(origin) {
    const response = await request(origin, '/healthz');
    if (!object(response) || response.status !== 'ok') throw new PortalError('invalid');
    return response.developmentMode===true;
  },
  async demoSession(origin) {
    const response=await request(origin,'/v1/development/session',{method:'POST',body:{}});
    if(!object(response)||typeof response.token!=='string'||!/^[a-f0-9]{64}$/.test(response.token))throw new PortalError('invalid');
    return response.token;
  },
  async signIn(origin, username, password) {
    const response = await request(origin, '/v1/sessions', { method: 'POST', body: { username, password } });
    if (!object(response) || typeof response.token !== 'string' || !/^[a-f0-9]{64}$/.test(response.token)) throw new PortalError('invalid');
    return response.token;
  },
  async learners(session) {
    return learners(await request(session.origin, '/v1/learners', { token: session.token }));
  },
  async addLearner(session, displayName) {
    await request(session.origin, '/v1/learners', { method: 'POST', token: session.token, body: { displayName } });
  },
  async week(session, { from, to, learnerId }): Promise<PlannerWeek> {
    const query = new URLSearchParams({ from, to });
    if (learnerId) query.set('learnerId', learnerId);
    const data = await request(session.origin, '/v1/planner?' + query.toString(), { token: session.token });
    if (!object(data) || !Array.isArray(data.occurrences) || !Array.isArray(data.records)) throw new PortalError('invalid');
    return { occurrences: data.occurrences.map(occurrence), records: data.records.map(record) };
  },
  async signOut(session) {
    await request(session.origin, '/v1/sessions/current', { method: 'DELETE', token: session.token });
  },
};
