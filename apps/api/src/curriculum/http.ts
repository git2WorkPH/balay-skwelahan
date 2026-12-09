import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../domain.js';
import type { CurriculumApplication, WriteResult } from './application.js';
import { approaches, catalogueRelease, primaryYears, roadmaps, subjects } from './catalogue.js';
import { planInput } from './plan.js';
import { registrationChecklist } from './registry.js';

type Authenticate = (request: FastifyRequest, reply: FastifyReply) => Promise<{ actor: Actor } | undefined>;
const schema = (value: z.ZodType) => z.toJSONSchema(value, { target: 'draft-7', io: 'input' });
const learnerParams = z.object({ learnerId: z.uuid() });
const activation = z.object({ revisionId: z.uuid() }).strict();
const registration = z.object({ applicationDate: z.iso.date(), kind: z.enum(['initial', 'renewal']) }).strict();
const secured = [{ bearer: [] }];
const invalid = { code: 'invalid_input' };

function write(reply: FastifyReply, result: WriteResult, status: 201 | 204) {
  if (result === 'not_found') return reply.code(404).send({ code: 'learner_not_found' });
  if (result === 'conflict') return reply.code(409).send({ code: 'stale_program_revision' });
  return reply.code(status).send();
}

export function registerCurriculum(
  api: FastifyInstance, app: CurriculumApplication, authenticate: Authenticate,
) {
  api.get('/v1/curriculum/catalogue', { schema: { security: secured } }, async (request, reply) => {
    if (!await authenticate(request, reply)) return;
    return { catalogueRelease, primaryYears, approaches, subjects, roadmaps };
  });
  api.get('/v1/registration/checklist', {
    schema: { security: secured, querystring: schema(registration) },
  }, async (request, reply) => {
    if (!await authenticate(request, reply)) return;
    const input = registration.safeParse(request.query);
    if (!input.success) return reply.code(400).send(invalid);
    return registrationChecklist(input.data.applicationDate, input.data.kind);
  });

  const path = '/v1/learners/:learnerId/program';
  const params = schema(learnerParams);
  api.get(path, { schema: { security: secured, params } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const { learnerId } = learnerParams.parse(request.params);
    const saved = await app.read(auth.actor, learnerId);
    return saved ?? reply.code(404).send({ code: 'learner_not_found' });
  });
  api.post(path + '/revisions', {
    bodyLimit: 81920, schema: { security: secured, params, body: schema(planInput) },
  }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = planInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    const { learnerId } = learnerParams.parse(request.params);
    return write(reply, await app.save(auth.actor, learnerId, input.data), 201);
  });
  api.post(path + '/activation', {
    schema: { security: secured, params, body: schema(activation) },
  }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = activation.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    const { learnerId } = learnerParams.parse(request.params);
    return write(reply, await app.activate(auth.actor, learnerId, input.data.revisionId), 204);
  });
}
