import type { Actor } from "../domain.js";
import { generatePlan } from "./plan.js";
import type { Plan, PlanInput } from "./plan.js";

export interface ProgramRevision {
  id: string;
  createdAt: string;
  plan: Plan;
}
export interface ProgramState {
  activeRevisionId: string | null;
  history: ProgramRevision[];
}
export type WriteResult = "saved" | "not_found" | "conflict";
export interface ProgramStore {
  read(actor: Actor, learnerId: string): Promise<ProgramState | undefined>;
  save(
    actor: Actor,
    learnerId: string,
    plan: Plan,
    expectedRevision?: string,
  ): Promise<WriteResult>;
  activate(
    actor: Actor,
    learnerId: string,
    revisionId: string,
  ): Promise<WriteResult>;
}

export class CurriculumApplication {
  constructor(private readonly store: ProgramStore) {}

  read(actor: Actor, learnerId: string) {
    return this.store.read(actor, learnerId);
  }

  save(actor: Actor, learnerId: string, input: PlanInput) {
    const { expectedRevision, ...settings } = input;
    return this.store.save(
      actor,
      learnerId,
      generatePlan(settings),
      expectedRevision,
    );
  }

  activate(actor: Actor, learnerId: string, revisionId: string) {
    return this.store.activate(actor, learnerId, revisionId);
  }
}
