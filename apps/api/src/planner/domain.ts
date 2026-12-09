import { z } from 'zod';

const identifier = z.uuid().transform((value) => value.toLowerCase());
export const learnerId = identifier;
export const day = z.iso.date().refine((value) => value >= '2000-01-01' && value <= '2099-12-31');
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const title = z.string().trim().min(1).max(120);
const requiredRevision = z.number().int().min(1);
const minutes = z.number().int().min(1).max(600);
export const calendar = z.object({ from: day, to: day, learnerId: learnerId.optional() }).strict()
  .refine(({ from, to }) => from <= to && (Date.parse(to) - Date.parse(from)) / 86400000 <= 92);

export const occurrenceInput = z.object({
  requestId: identifier,
  title, subject: title, instructions: z.string().trim().max(1200).default(''),
  date: day, time: time.nullable(), minutes, learners: z.array(learnerId).min(1).max(12),
  repeatWeeks: z.number().int().min(1).max(16).default(1), programRevisionId: identifier.optional(),
}).strict().refine(({ learners }) => new Set(learners).size === learners.length)
  .refine(({ date, repeatWeeks }) => Date.parse(date) + (repeatWeeks - 1) * 7 * 86400000 <= Date.parse('2099-12-31'));

export const rescheduleInput = z.object({ date: day, time: time.nullable(), expectedRevision: requiredRevision }).strict();
export const cancelInput = z.object({ expectedRevision: requiredRevision }).strict();
export const participationInput = z.object({
  state: z.enum(['planned', 'in_progress', 'completed', 'skipped']),
  actualDate: day.nullable(),
  actualMinutes: minutes.nullable(),
  expectedRevision: requiredRevision,
  expectedOccurrenceRevision: requiredRevision,
}).strict().refine(({ state, actualDate, actualMinutes }) =>
  state === 'completed' ? actualDate !== null : actualDate === null && actualMinutes === null,
);
export const learningRecordInput = z.object({
  id: identifier, learnerId, participationId: identifier.optional(), date: day,
  kind: z.enum(['activity', 'observation']), title, note: z.string().trim().max(1600).default(''),
}).strict();

export type CalendarQuery = z.output<typeof calendar>;
export type OccurrenceInput = z.output<typeof occurrenceInput>;
export type RescheduleInput = z.output<typeof rescheduleInput>;
export type ParticipationInput = z.output<typeof participationInput>;
export type LearningRecordInput = z.output<typeof learningRecordInput>;

export function weeklyDates(start: string, count: number) {
  const initial = Date.parse(start);
  return Array.from({ length: count }, (_, index) =>
    new Date(initial + index * 7 * 86400000).toISOString().slice(0, 10),
  );
}
