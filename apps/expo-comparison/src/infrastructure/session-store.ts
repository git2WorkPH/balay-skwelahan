import {bind} from './mac-link';
import { cachedSnapshot } from "./offline";
import * as SecureStore from 'expo-secure-store';
import { PortalError } from '../application/portal';
import type { PortalStorage, Session } from '../application/portal';

const key = 'skwelahan-balay.expo-comparison.session';

export const secureSessionStore: PortalStorage = {
  async cached(session){return (await cachedSnapshot(session))?.learners.map(({id,displayName})=>({id,displayName}));},
  async load() {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (!value) return undefined;
      const parsed: Partial<Session> | null = JSON.parse(value);
      if(!parsed||typeof parsed.origin!=='string'||typeof parsed.token!=='string')return undefined;
      const session={origin:parsed.origin,token:parsed.token,pin:parsed.pin};
      bind(session);
      return session;
    } catch { throw new PortalError('storage'); }
  },
  async save(session) {
    try {
      await SecureStore.setItemAsync(key, JSON.stringify(session), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    } catch { throw new PortalError('storage'); }
  },
  async clear() {
    try { await SecureStore.deleteItemAsync(key); }
    catch { throw new PortalError('storage'); }
  },
};
