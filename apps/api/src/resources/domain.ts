import { isIP } from 'node:net';
import { z } from 'zod';

export const resourceId = z.uuid().transform((value) => value.toLowerCase());
export const costs = ['free', 'free_with_registration', 'freemium', 'free_trial', 'paid', 'unverified'] as const;
export const kinds = ['worksheet', 'video', 'book', 'interactive', 'printable', 'lesson_plan', 'experiment', 'game', 'excursion', 'teaching_guide'] as const;
export const stages = ['Early Stage 1', 'Stage 1', 'Stage 2', 'Stage 3'] as const;
const shortText = z.string().trim().min(1).max(120);
const note = z.string().trim().max(1000).default('');

export function cleanPublicURL(input: string) {
  if (!/^https:\/\//i.test(input) || /[\\\s]/.test(input)
    || Array.from(input).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return undefined;
  let url: URL;
  try { url = new URL(input); } catch { return undefined; }
  const host = url.hostname.toLowerCase();
  if (
    !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host) || isIP(host) ||
    /\.(?:local|localhost|internal|lan|home|test|example|invalid|onion)$/.test(host) ||
    url.username || url.password || url.port || url.search || url.hash || /[?@#]/.test(input)
  ) return undefined;
  return url.href;
}

const publicURL = z.string().trim().max(1200).transform((value, ctx) => {
  const safe = cleanPublicURL(value);
  if (safe) return safe;
  ctx.addIssue({ code: 'custom', message: 'Use a public HTTPS link without query, fragment or credentials' });
  return z.NEVER;
});

export const manualResource = z.object({
  id: resourceId, title: shortText, provider: shortText, description: note, url: publicURL,
  subject: shortText, stage: z.enum(stages).optional(), kind: z.enum(kinds), cost: z.enum(costs).default('unverified'),
  account: z.enum(['none', 'required', 'unverified']).default('unverified'),
  objective: note,
}).strict();

export const resourceQuery = z.object({
  q: z.string().trim().max(100).optional(), subject: shortText.optional(), stage: z.enum(stages).optional(),
  cost: z.enum(costs).optional(), kind: z.enum(kinds).optional(), saved: z.literal('true').optional(),
  objective: z.string().trim().max(120).optional(),
}).strict();

export const bookmarkInput = z.object({
  favourite: z.boolean(), notes: note, rating: z.number().int().min(1).max(5).nullable(),
  expectedRevision: z.number().int().min(0),
}).strict();

export type ManualResource = z.output<typeof manualResource>;
export type ResourceQuery = z.output<typeof resourceQuery>;
export type BookmarkInput = z.output<typeof bookmarkInput>;

export type Resource = {
  id: string; title: string; provider: string; description: string; url: string; subject: string;
  stage?: typeof stages[number]; year?: number; kind: typeof kinds[number]; cost: typeof costs[number];
  account: 'none' | 'required' | 'unverified'; objective: string; outcomes: string[];
  licence: string; verifiedOn?: string; status: 'verified' | 'unverified'; accessibility: string;
};
export type Bookmark = Omit<BookmarkInput, 'expectedRevision'> & { revision: number };
export type ResourceEntry = Resource & { bookmark?: Bookmark; brokenLinkReportedAt?: string; reasons: string[] };

export function matches(resource: Resource, query: ResourceQuery) {
  const text = [resource.title, resource.provider, resource.description, resource.subject, resource.objective].join(' ').toLowerCase();
  return (!query.q || query.q.toLowerCase().split(/\s+/).every((word) => text.includes(word)))
    && (!query.subject || resource.subject.toLowerCase() === query.subject.toLowerCase())
    && (!query.stage || resource.stage === query.stage) && (!query.cost || resource.cost === query.cost)
    && (!query.kind || resource.kind === query.kind);
}

export function rank(resource: Resource, query: ResourceQuery) {
  const reasons: string[] = [];
  let score = 0;
  if (query.subject?.toLowerCase() === resource.subject.toLowerCase()) { score += 8; reasons.push('Subject match'); }
  if (query.stage && resource.stage === query.stage) { score += 6; reasons.push('Stage match'); }
  if (query.objective && resource.objective.toLowerCase().includes(query.objective.toLowerCase())) { score += 5; reasons.push('Learning objective match'); }
  if (resource.cost === 'free' && resource.status === 'verified') { score += 3; reasons.push('Verified free'); }
  if (resource.account === 'none') { score++; reasons.push('No account indicated'); }
  return { score, reasons };
}
