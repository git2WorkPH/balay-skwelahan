import { subjects } from "../curriculum/catalogue.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../domain.js';
import type { reports } from './application.js';

const params = z.strictObject({ learner: z.uuid() });
const query = z.strictObject({
  term: z.enum(['0','1','2','3','4']), subject: z.string().max(100).default(''),
  kind: z.enum(['Progress','Coverage','Portfolio','Renewal']), notes: z.enum(['yes','no']).default('no'),
});
type Authenticate = (req: FastifyRequest, reply: FastifyReply) => Promise<{actor: Actor} | undefined>;
const schema = (value: z.ZodType) => z.toJSONSchema(value,{ target:'draft-7',io:'input' });
export function registerReports(api: FastifyInstance, generate: ReturnType<typeof reports>, authenticate: Authenticate) {
  api.get('/v1/learners/:learner/reports', { schema: {
    security: [{bearer:[]}], params: schema(params), querystring: schema(query),
  } }, async (req,reply) => {
    const auth = await authenticate(req,reply);
    if (!auth) return;
    const filters = query.safeParse(req.query);
    if (!filters.success || (filters.data.subject && !subjects.some(s => s.name === filters.data.subject))) return reply.code(400).send({code:'invalid_input'});
    const result = await generate(auth.actor,params.parse(req.params).learner,filters.data);
    return result ?? reply.code(404).send({code:'learner_not_found'});
  });
}
