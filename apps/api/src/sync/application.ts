import type { Actor } from '../domain.js';
import type { Command, Snapshot } from './domain.js';

export interface SyncStore {
  snapshot(actor:Actor):Promise<Omit<Snapshot,'documents'>>;
  apply(actor:Actor,change:Command):Promise<boolean>;
}
export class Synchronise {
  constructor(private store:SyncStore,private documents:readonly string[]) {}
  async read(actor:Actor) {
    return {...await this.store.snapshot(actor),documents:this.documents};
  }
  submit(actor:Actor,owner:string,change:Command) {
    return owner === actor.parentId && this.store.apply(actor,change);
  }
}
