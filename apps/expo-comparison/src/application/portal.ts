import { localAddress } from '../domain/local-address';
import { learningWeek } from '../domain/learning-week';

export type Learner = { id: string; displayName: string };
export type Participation = { learnerId: string; state: 'planned' | 'in_progress' | 'completed' | 'skipped' };
export type Occurrence = {
  id: string; title: string; subject: string; date: string; time: string | null;
  minutes: number; cancelled: boolean; participants: Participation[];
};
export type LearningRecord = { id: string; learnerId: string; date: string; title: string };
export type PlannerWeek = { occurrences: Occurrence[]; records: LearningRecord[] };
export type Session = { origin: string; token: string; pin?:string; development?: true };

export class PortalError extends Error {
  constructor(readonly kind: 'address' | 'connection' | 'unauthorised' | 'invalid' | 'storage' | 'input' | 'conflict') {
    super(kind);
  }
}

export interface PortalAPI {
  pair?(): Promise<Session>;
  check(origin: string): Promise<void | boolean>;
  demoSession?(origin: string): Promise<string>;
  signIn(origin: string, username: string, password: string): Promise<string>;
  learners(session: Session): Promise<Learner[]>;
  addLearner(session: Session, name: string): Promise<void>;
  week(session: Session, query: { from: string; to: string; learnerId?: string }): Promise<PlannerWeek>;
  signOut(session: Session): Promise<void>;
}
export interface PortalStorage {
  cached?(session:Session):Promise<Learner[]|undefined>;
  load(): Promise<Session | undefined>;
  save(session: Session): Promise<void>;
  clear(): Promise<void>;
}

export class ParentPortal {
  constructor(private readonly api: PortalAPI, private readonly storage: PortalStorage, private readonly now = () => new Date()) {}

  async connect(address: string) {
    const origin = localAddress(address);
    if (!origin) throw new PortalError('address');
    await this.api.check(origin);
    return origin;
  }

  private async enterDemo(origin:string) {
    if (!this.api.demoSession) throw new PortalError('invalid');
    const session:Session = {origin,token:await this.api.demoSession(origin),development:true};
    return {origin,session,learners:await this.api.learners(session)};
  }

  async open(address:string) {
    const origin=localAddress(address);
    if (!origin) throw new PortalError('address');
    if (await this.api.check(origin)===true) return this.enterDemo(origin);
    return {origin,session:undefined,learners:[]};
  }

  async restore() {
    const stored = await this.storage.load();
    if (!stored || localAddress(stored.origin) !== stored.origin || !/^[a-f0-9]{64}$/.test(stored.token)) return undefined;
    try { if(await this.api.check(stored.origin)===true)return await this.enterDemo(stored.origin); }
    catch (error) {
      if (error instanceof PortalError && error.kind==='connection' && this.storage.cached) {
        const learners = await this.storage.cached(stored);
        if (learners) return {session:stored,learners};
      }
      throw error;
    }
    try { return { session: stored, learners: await this.api.learners(stored) }; }
    catch (error) {
      if (!(error instanceof PortalError) || error.kind !== 'unauthorised') throw error;
      await this.storage.clear();
      return { origin: stored.origin };
    }
  }

  async pair(){
    if(!this.api.pair)throw new PortalError('invalid');
    const session=await this.api.pair();
    const learners=await this.api.learners(session);
    await this.storage.save(session);
    return {session,learners};
  }

  async signIn(origin: string, username: string, password: string) {
    if (localAddress(origin) !== origin || !username.trim() || !password) throw new PortalError('input');
    const token = await this.api.signIn(origin, username.trim().toLowerCase(), password);
    const session = { origin, token };
    const learners = await this.api.learners(session);
    await this.storage.save(session);
    return { session, learners };
  }

  learners(session: Session) { return this.api.learners(session); }

  async addLearner(session: Session, name: string) {
    const displayName = name.trim();
    if (!displayName || displayName.length > 80) throw new PortalError('input');
    await this.api.addLearner(session, displayName);
  }

  week(session: Session, offset: number, learnerId?: string) {
    return this.api.week(session, { ...this.weekRange(offset), learnerId });
  }

  weekRange(offset: number) { return learningWeek(this.now(), offset); }

  async signOut(session: Session) {
    if (!session.development) await this.storage.clear();
    try { await this.api.signOut(session); }
    catch { return false; }
    return true;
  }

  expire() { return this.storage.clear(); }
}
