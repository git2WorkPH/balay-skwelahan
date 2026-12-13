import { z } from 'zod';
const base = z.strictObject({id:z.uuid(), learner:z.uuid(), date:z.iso.date()});
export const command = z.discriminatedUnion('kind',[
  base.extend({kind:z.literal('complete'), participation:z.uuid(), revision:z.int().positive(), occurrenceRevision:z.int().positive()}),
  base.extend({kind:z.literal('journal'),subject:z.string().trim().min(1).max(100),note:z.string().trim().min(1).max(2000),
    level:z.enum(['Not introduced','Introduced','Developing','Practising','Demonstrated','Mastered']).nullish()}),
]);
export type Command = z.infer<typeof command>;
export type Lesson = {id:string; learner:string; title:string; date:string; state:string; revision:number; occurrenceRevision:number};
export type Snapshot = {owner:string; learners:{id:string;displayName:string;units:string[]}[];lessons:Lesson[];documents:string[]};
