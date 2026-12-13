import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../domain.js';
import type { ResourceApplication, ResourceResult } from './application.js';
import { bookmarkInput, manualResource, resourceId, resourceQuery } from './domain.js';

type Authenticate = (request: FastifyRequest, reply: FastifyReply) => Promise<{ actor: Actor } | undefined>;
const schema = (value: z.ZodType) => z.toJSONSchema(value, { target: 'draft-7', io: 'input' });
const params = z.object({ id: resourceId });
const lessonParams = z.object({ id: resourceId, resourceId });
const security = [{ bearer: [] }];
const invalid = { code: 'invalid_input' };

function respond(reply: FastifyReply, result: ResourceResult, success: 201 | 204) {
  if (result === 'not_found') return reply.code(404).send({ code: 'resource_not_found' });
  if (result === 'conflict') return reply.code(409).send({ code: 'resource_conflict' });
  return reply.code(success).send();
}

export function registerResources(api: FastifyInstance, app: ResourceApplication, authenticate: Authenticate) {
  api.get('/v1/resources', { schema: { security, querystring: schema(resourceQuery) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = resourceQuery.safeParse(request.query);
    return input.success ? app.list(auth.actor, input.data) : reply.code(400).send(invalid);
  });
  api.post('/v1/resources', { schema: { security, body: schema(manualResource) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = manualResource.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.create(auth.actor, input.data), 201);
  });
  api.put('/v1/resources/:id/bookmark', { schema: { security, params: schema(params), body: schema(bookmarkInput) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = bookmarkInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return respond(reply, await app.bookmark(auth.actor, params.parse(request.params).id, input.data), 204);
  });
  api.put('/v1/resources/:id/broken-link', { schema: { security, params: schema(params) } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    return respond(reply, await app.report(auth.actor, params.parse(request.params).id), 204);
  });
  for (const [path, kind] of [['/v1/occurrences/:id/resources', 'lesson'], ['/v1/program-revisions/:id/resources', 'program']] as const) {
    api.get(path, { schema: { security, params: schema(params) } }, async (request, reply) => {
      const auth = await authenticate(request, reply);
      if (!auth) return;
      return (await app.linked(auth.actor, { kind, id: params.parse(request.params).id })) ?? reply.code(404).send({ code: 'target_not_found' });
    });
    for (const method of ['PUT', 'DELETE'] as const) {
      api.route({
        method, url: path + '/:resourceId', schema: { security, params: schema(lessonParams) },
        async handler(request, reply) {
          const auth = await authenticate(request, reply);
          if (!auth) return;
          const { id, resourceId } = lessonParams.parse(request.params);
          const target = { kind, id };
          const result = method === 'PUT' ? await app.attach(auth.actor, target, resourceId) : await app.detach(auth.actor, target, resourceId);
          return respond(reply, result, 204);
        },
      });
    }
  }
}
