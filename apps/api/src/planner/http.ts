import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../domain.js';
import type { PlannerApplication, PlannerResult } from './application.js';
import { calendar, cancelInput, learningRecordInput, occurrenceInput, participationInput, rescheduleInput } from './domain.js';

type Authenticate = (request: FastifyRequest, reply: FastifyReply) => Promise<{ actor: Actor } | undefined>;
const schema = (value: z.ZodType) => z.toJSONSchema(value, { target: 'draft-7', io: 'input' });
const params = z.object({ id: z.uuid() });
const security = [{ bearer: [] }];
const invalid = { code: 'invalid_input' };

function respond(reply: FastifyReply, result: PlannerResult, success: 201 | 204) {
  if (result === 'not_found') return reply.code(404).send({ code: 'planner_record_not_found' });
  if (result === 'conflict') return reply.code(409).send({ code: 'planner_conflict' });
  return reply.code(success).send();
}

export function registerPlanner(api: FastifyInstance, app: PlannerApplication, authenticate: Authenticate) {
  api.get('/v1/planner', { schema: { security, querystring: schema(calendar) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = calendar.safeParse(request.query);
    if (!input.success) return reply.code(400).send(invalid);
    return app.calendar(auth.actor, input.data);
  });

  api.post('/v1/occurrences', { schema: { security, body: schema(occurrenceInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = occurrenceInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.create(auth.actor, input.data), 201);
  });

  api.post('/v1/occurrences/:id/reschedule', { schema: { security, params: schema(params), body: schema(rescheduleInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = rescheduleInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.reschedule(auth.actor, params.parse(request.params).id, input.data), 204);
  });

  api.post('/v1/occurrences/:id/cancel', { schema: { security, params: schema(params), body: schema(cancelInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = cancelInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.cancel(auth.actor, params.parse(request.params).id, input.data.expectedRevision), 204);
  });

  api.post('/v1/participations/:id/state', { schema: { security, params: schema(params), body: schema(participationInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = participationInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.recordParticipation(auth.actor, params.parse(request.params).id, input.data), 204);
  });

  api.post('/v1/learning-records', { schema: { security, body: schema(learningRecordInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = learningRecordInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.addRecord(auth.actor, input.data), 201);
  });
}
