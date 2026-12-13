import type { Entry, Target, Chunk } from './domain.js';
import { validChunk } from './domain.js';

export interface PortfolioStore {
  units(scope: Omit<Target,"id">): Promise<unknown[]>;
  list(scope: Omit<Target,'id'>): Promise<unknown[]>;
  exists(target: Target): Promise<boolean>;
  save(scope: Omit<Target,'id'>, entry: Entry, previous?: {id:string; revision:number}): Promise<boolean>;
  remove(target: Target, revision: number): Promise<boolean>;
}
export interface MediaStorage {
  append(target: Target, part: Chunk): Promise<boolean>;
  read(target: Target, preview: boolean): Promise<Buffer | undefined>;
  purge(target: Target): Promise<void>;
}
export class Portfolio {
  constructor(readonly store: PortfolioStore, private readonly files: MediaStorage) {}
  async attach(target: Target, part: Chunk) {
    if (!validChunk(part) || !await this.store.exists(target)) return false;
    const saved = await this.files.append(target, part);
    if (await this.store.exists(target)) return saved;
    await this.files.purge(target);
    return false;
  }
  async read(target: Target, preview: boolean) {
    if (await this.store.exists(target)) return this.files.read(target, preview);
  }
  async remove(target: Target, revision: number) {
    if (!await this.store.remove(target, revision)) return false;
    await this.files.purge(target);
    return true;
  }
}
