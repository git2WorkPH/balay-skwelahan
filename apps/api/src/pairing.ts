import type { Credentials } from './application.js';
import type { Actor } from './domain.js';

export interface PairingStore {
  consume(digest:string):Promise<boolean>;
  resolveParent(passwordHash:string):Promise<Actor | undefined>;
  createSession(actor:Actor,digest:string,expires:Date):Promise<void>;
}

// The Mac operator authorises a device. The API cannot mint pairing codes over HTTP.
export class PairDevice {
  constructor(private readonly store:PairingStore, private readonly credentials:Credentials) {}
  async redeem(code:string) {
    if (!await this.store.consume(this.credentials.digest(code))) return undefined;
    const actor = await this.store.resolveParent(await this.credentials.hash(this.credentials.newToken()));
    if (!actor) return undefined;
    const token=this.credentials.newToken();
    const expires=new Date(Date.now()+90*24*60*60*1000);
    await this.store.createSession(actor,this.credentials.digest(token),expires);
    return {token,expiresAt:expires.toISOString()};
  }
}
