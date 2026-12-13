import { z } from 'zod';

export const scope = z.strictObject({ learner: z.uuid() });
export const target = scope.extend({ id: z.uuid() });
export const entry = z.strictObject({
  date: z.iso.date(),
  subject: z.string().trim().min(1).max(100),
  note: z.string().trim().min(1).max(2000),
  objective: z.string().trim().max(300),
  level: z.enum(['Not introduced','Introduced','Developing','Practising','Demonstrated','Mastered']).nullish(),
  lesson: z.uuid().nullish(),
  unit: z.string().regex(/^[0-9a-f-]{36}:[1-9][0-9]*:[1-9][0-9]*$/).max(60).nullish(),
  reviewed: z.boolean(),
  include: z.boolean(),
});
export const edit = entry.extend({ revision: z.int().positive() });
export type Entry = z.infer<typeof entry>;
export type Target = z.infer<typeof target> & { household: string };
export const chunkSize = 384 * 1024;
export const upload = z.strictObject({
  kind: z.enum(['photo','video','worksheet']),
  transfer: z.string().regex(/^[a-zA-Z0-9-]{12,64}$/),
  index: z.int().min(0).max(63),
  last: z.boolean(),
  data: z.string().min(4).max(chunkSize * 4 / 3).refine(value => z.base64().safeParse(value).success),
});
export type Chunk = z.infer<typeof upload>;
export function validChunk(chunk: Chunk) {
  const size = Buffer.byteLength(chunk.data, 'base64');
  return chunk.last ? size > 0 && size <= chunkSize : size === chunkSize && chunk.index < 63;
}
