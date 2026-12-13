import type { Actor } from '../domain.js';
import { report, type Filters, type Snapshot } from './domain.js';

export type ReadSnapshot = (actor: Actor, learner: string, includeNotes: boolean) => Promise<Snapshot | undefined>;
export function reports(read: ReadSnapshot) {
  return async (actor: Actor, learner: string, filters: Filters) => {
    const snapshot = await read(actor, learner, filters.notes === "yes" && filters.kind !== "Coverage");
    return snapshot && report(snapshot, filters);
  };
}
