import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localAPI } from './api';

const { fetch } = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('expo/fetch', () => ({ fetch }));

const origin = 'https://server.local:8443';
const token = 'a'.repeat(64);
const result = (status: number, value: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => value });

beforeEach(() => fetch.mockReset());

describe('Expo HTTP adapter', () => {
  it('uses an unauthenticated health probe and blocks redirects on authenticated requests', async () => {
    fetch.mockResolvedValueOnce(result(200, { status: 'ok' })).mockResolvedValueOnce(result(200, []));
    await localAPI.check(origin);
    await localAPI.learners({ origin, token });
    expect(fetch).toHaveBeenNthCalledWith(1, origin + '/healthz', expect.objectContaining({ headers: { Accept: 'application/json' }, redirect: 'error' }));
    expect(fetch).toHaveBeenNthCalledWith(2, origin + '/v1/learners', expect.objectContaining({
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
      redirect: 'error', credentials: 'omit',
    }));
  });
  it('fails before sending credentials if the origin does not pass LAN validation', async () => {
    await expect(localAPI.learners({ origin: 'https://example.org', token })).rejects.toThrow('address');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('validates the weekly planner shape and the request date range', async () => {
    fetch.mockResolvedValueOnce(result(200, { occurrences: [], records: [] }))
      .mockResolvedValueOnce(result(200, { occurrences: [{ title: 'Malformed lesson' }], records: [] }));
    const query = { from: '2027-10-04', to: '2027-10-10', learnerId: 'synthetic-learner' };
    expect(await localAPI.week({ origin, token }, query)).toEqual({ occurrences: [], records: [] });
    expect(fetch.mock.calls[0]?.[0]).toBe(origin + '/v1/planner?from=2027-10-04&to=2027-10-10&learnerId=synthetic-learner');
    await expect(localAPI.week({ origin, token }, query)).rejects.toThrow('invalid');
  });
});
