import type { Actor } from '../domain.js';
import { weeklyDates } from './domain.js';
import type { CalendarQuery, OccurrenceInput, ParticipationInput, RescheduleInput, LearningRecordInput } from './domain.js';

export type PlannerResult = 'saved' | 'not_found' | 'conflict';
export type Participation = {
  id: string;
  learnerId: string;
  state: ParticipationInput['state'];
  revision: number;
  actualDate: string | null;
  actualMinutes: number | null;
};
export type Occurrence = {
  id: string;
  title: string;
  subject: string;
  instructions: string;
  date: string;
  time: string | null;
  minutes: number;
  revision: number;
  cancelled: boolean;
  programRevisionId: string | null;
  participants: Participation[];
  scheduleHistory: { previousDate: string; previousTime: string | null; revision: number }[];
};
export type LearningRecord = Omit<LearningRecordInput, 'participationId'> & { participationId: string | null };
export interface PlannerStore {
  calendar(actor: Actor, query: CalendarQuery): Promise<{ occurrences: Occurrence[]; records: LearningRecord[] }>;
  create(actor: Actor, input: OccurrenceInput, dates: string[]): Promise<PlannerResult>;
  reschedule(actor: Actor, id: string, input: RescheduleInput): Promise<PlannerResult>;
  cancel(actor: Actor, id: string, revision: number): Promise<PlannerResult>;
  recordParticipation(actor: Actor, id: string, input: ParticipationInput): Promise<PlannerResult>;
  addRecord(actor: Actor, input: LearningRecordInput): Promise<PlannerResult>;
}

export class PlannerApplication {
  constructor(private readonly store: PlannerStore) {}

  calendar(actor: Actor, query: CalendarQuery) { return this.store.calendar(actor, query); }
  create(actor: Actor, input: OccurrenceInput) {
    return this.store.create(actor, input, weeklyDates(input.date, input.repeatWeeks));
  }
  reschedule(actor: Actor, id: string, input: RescheduleInput) { return this.store.reschedule(actor, id, input); }
  cancel(actor: Actor, id: string, revision: number) { return this.store.cancel(actor, id, revision); }
  recordParticipation(actor: Actor, id: string, input: ParticipationInput) {
    return this.store.recordParticipation(actor, id, input);
  }
  addRecord(actor: Actor, input: LearningRecordInput) { return this.store.addRecord(actor, input); }
}
