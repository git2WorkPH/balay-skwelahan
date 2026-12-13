import { describe, expect, it, vi } from 'vitest';
import { localAddress } from '../domain/local-address';
import { learningWeek } from '../domain/learning-week';
import { ParentPortal, PortalError } from './portal';
import type { PortalAPI, PortalStorage } from './portal';

const origin = 'https://server.local:8443';
const token = 'a'.repeat(64);
const learner = { id: 'synthetic-learner', displayName: 'Learner A' };
const session = { origin, token };

function fixture() {
  const api = {
    check: vi.fn<PortalAPI['check']>().mockResolvedValue(undefined),
    signIn: vi.fn<PortalAPI['signIn']>().mockResolvedValue(token),
    learners: vi.fn<PortalAPI['learners']>().mockResolvedValue([learner]),
    addLearner: vi.fn<PortalAPI['addLearner']>().mockResolvedValue(undefined),
    week: vi.fn<PortalAPI['week']>().mockResolvedValue({ occurrences: [], records: [] }),
    signOut: vi.fn<PortalAPI['signOut']>().mockResolvedValue(undefined),
  };
  const storage = {
    load: vi.fn<PortalStorage['load']>().mockResolvedValue(undefined),
    save: vi.fn<PortalStorage['save']>().mockResolvedValue(undefined),
    clear: vi.fn<PortalStorage['clear']>().mockResolvedValue(undefined),
  };
  return { api, storage, portal: new ParentPortal(api, storage, () => new Date('2027-10-03T13:05:00Z')) };
}

describe('comparison client rules', () => {
  it('allows private HTTPS and rejects public hosts, credentials and ambiguous numeric forms', () => {
    expect(localAddress(' HTTPS://Server.Local:8443/ ')).toBe(origin);
    expect(localAddress('https://192.168.0.25:8443')).toBe('https://192.168.0.25:8443');
    for (const value of [
      'http://server.local', 'https://example.org', 'https://8.8.8.8',
      'https://user@server.local', 'https://server.local/a', 'https://server.local/?token=test',
      'https://0177.0.0.1:8443', 'https://server.local:65536',
    ]) expect(localAddress(value)).toBeUndefined();
  });

  it('uses the Sydney Monday boundary across daylight-saving change', () => {
    expect(learningWeek(new Date('2027-10-03T13:05:00Z'), 0)).toEqual({ from: '2027-10-04', to: '2027-10-10' });
    expect(learningWeek(new Date('2027-10-03T12:55:00Z'), 0)).toEqual({ from: '2027-09-27', to: '2027-10-03' });
  });

  it('calls health before connecting and persists an origin-bound token without a password', async () => {
    const { api, storage, portal } = fixture();
    await expect(portal.connect('https://example.org')).rejects.toThrow('address');
    expect(api.check).not.toHaveBeenCalled();
    expect(await portal.connect(origin)).toBe(origin);
    expect(await portal.signIn(origin, ' PARENT_TEST ', 'synthetic-password')).toEqual({ session, learners: [learner] });
    expect(api.signIn).toHaveBeenCalledWith(origin, 'parent_test', 'synthetic-password');
    expect(storage.save).toHaveBeenCalledExactlyOnceWith(session);
  });

  it('uses the session for learner creation and for a filtered planner week', async () => {
    const { api, portal } = fixture();
    await portal.addLearner(session, ' Learner A ');
    await portal.week(session, -1, learner.id);
    expect(api.addLearner).toHaveBeenCalledExactlyOnceWith(session, learner.displayName);
    expect(api.week).toHaveBeenCalledExactlyOnceWith(session, { from: '2027-09-27', to: '2027-10-03', learnerId: learner.id });
  });

  it('clears expired credentials and reports local sign-out when the server is offline', async () => {
    const { api, storage, portal } = fixture();
    storage.load.mockResolvedValue(session);
    api.learners.mockRejectedValue(new PortalError('unauthorised'));
    expect(await portal.restore()).toEqual({ origin });
    api.signOut.mockRejectedValue(new PortalError('connection'));
    expect(await portal.signOut(session)).toBe(false);
    expect(storage.clear).toHaveBeenCalledTimes(2);
  });
});

it('enters a declared practice server without touching saved credentials',async()=>{
  const {api,storage}=fixture();
  api.check.mockResolvedValue(true);
  const demoSession=vi.fn(async()=>token);
  const portal=new ParentPortal({...api,demoSession},storage);
  const result=await portal.open(origin);
  expect(result.session?.development).toBe(true);
  expect(api.signIn).not.toHaveBeenCalled();
  expect(storage.save).not.toHaveBeenCalled();
  if(result.session)await portal.signOut(result.session);
  expect(storage.clear).not.toHaveBeenCalled();
  api.check.mockResolvedValue(false);
  expect((await portal.open(origin)).session).toBeUndefined();
  expect(demoSession).toHaveBeenCalledTimes(1);
});
