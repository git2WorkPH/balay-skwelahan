import type { Actor, Learner } from './domain.js';

export interface HouseholdStore {
  bootstrap(name: string, username: string, passwordHash: string): Promise<Actor | undefined>;
  findParent(username: string): Promise<(Actor & { passwordHash: string }) | undefined>;
  createInvite(actor: Actor, digest: string, expires: Date): Promise<void>;
  redeemInvite(digest: string, username: string, passwordHash: string): Promise<Actor | undefined>;
  createSession(actor: Actor, digest: string, expires: Date): Promise<void>;
  findActor(digest: string): Promise<Actor | undefined>;
  revokeSession(actor: Actor, digest: string): Promise<void>;
  listLearners(actor: Actor): Promise<Learner[]>;
  createLearner(actor: Actor, name: string): Promise<Learner>;
}

export interface Credentials {
  hash(password: string): Promise<string>;
  verify(password: string, stored: string): Promise<boolean>;
  newToken(): string;
  digest(token: string): string;
  equals(left: string, right: string): boolean;
}

export class HouseholdApplication {
  constructor(
    private readonly store: HouseholdStore,
    private readonly security: Credentials,
    private readonly setupCode: string,
  ) {}

  async bootstrap(input: { code: string; householdName: string; username: string; password: string }) {
    if (!this.security.equals(input.code, this.setupCode)) return undefined;
    const actor = await this.store.bootstrap(input.householdName, input.username, await this.security.hash(input.password));
    return actor && this.session(actor);
  }

  async signIn(username: string, password: string, dummyHash: string) {
    const parent = await this.store.findParent(username);
    const verified = await this.security.verify(password, parent?.passwordHash ?? dummyHash);
    return verified && parent ? this.session(parent) : undefined;
  }

  async invite(actor: Actor) {
    const code = this.security.newToken();
    const expires = new Date(Date.now() + 15 * 60 * 1000);
    await this.store.createInvite(actor, this.security.digest(code), expires);
    return { code, expiresAt: expires.toISOString() };
  }

  async redeem(input: { code: string; username: string; password: string }) {
    const actor = await this.store.redeemInvite(
      this.security.digest(input.code), input.username, await this.security.hash(input.password),
    );
    return actor && this.session(actor);
  }

  actor(token: string) { return this.store.findActor(this.security.digest(token)); }
  signOut(actor: Actor, token: string) { return this.store.revokeSession(actor, this.security.digest(token)); }
  listLearners(actor: Actor) { return this.store.listLearners(actor); }
  addLearner(actor: Actor, name: string) { return this.store.createLearner(actor, name); }

  private async session(actor: Actor) {
    const token = this.security.newToken();
    const expires = new Date(Date.now() + 12 * 60 * 60 * 1000);
    await this.store.createSession(actor, this.security.digest(token), expires);
    return { token, expiresAt: expires.toISOString() };
  }
}
