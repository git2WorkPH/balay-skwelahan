import { z } from 'zod';

export const credentials = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,40}$/),
  password: z.string().min(12).max(128),
}).strict();

export const invitationCode = z.string().regex(/^[a-f0-9]{64}$/);
export const bootstrapInput = credentials.extend({
  code: invitationCode,
  householdName: z.string().trim().min(1).max(80),
});
export const redemptionInput = credentials.extend({ code: invitationCode });
export const learnerInput = z.object({
  displayName: z.string().trim().min(1).max(80),
}).strict();

export type Actor = Readonly<{ parentId: string; householdId: string }>;
export type Learner = Readonly<{ id: string; displayName: string }>;
