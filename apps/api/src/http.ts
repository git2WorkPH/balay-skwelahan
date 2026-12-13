import type { PairDevice } from './pairing.js';
import { registerSync } from "./sync/http.js";
import type { Synchronise } from "./sync/application.js";
import { registerReports } from "./reports/http.js";
import type { reports } from "./reports/application.js";
import type { Portfolio } from "./portfolio/application.js";
import { registerPortfolio } from "./portfolio/http.js";
import Fastify from 'fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { z } from 'zod';
import type { CurriculumApplication } from './curriculum/application.js';
import { registerCurriculum } from './curriculum/http.js';
import type { HouseholdApplication } from './application.js';
import { bootstrapInput, credentials, learnerInput, redemptionInput } from './domain.js';

import type { PlannerApplication } from './planner/application.js';
import { registerPlanner } from './planner/http.js';

import type { ResourceApplication } from './resources/application.js';
import { registerResources } from './resources/http.js';

const invalid = { code: 'invalid_input' };
const unauthorised = { code: 'unauthorised' };
const failed = { code: 'request_failed' };
const jsonSchema = (schema: z.ZodType) => z.toJSONSchema(schema, { io: 'input', target: 'draft-7' });
const sessionResponse = jsonSchema(z.object({ token: z.string(), expiresAt: z.string() }));
const problemResponse = jsonSchema(z.object({ code: z.string() }));
const learnerResponse = z.object({ id: z.uuid(), displayName: z.string() });
const secured = [{ bearer: [] }];

export async function buildHttp(application: HouseholdApplication, dummyHash: string, curriculum: CurriculumApplication, planner: PlannerApplication, resources: ResourceApplication, portfolio: Portfolio, generate: ReturnType<typeof reports>, sync: Synchronise, issueDemo?: () => Promise<{token:string;expiresAt:string}>, pairing?: PairDevice) {
  const api = Fastify({ logger: false, bodyLimit: 8192, ajv: { customOptions: { coerceTypes: false, removeAdditional: false } } });
  await api.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  await api.register(swagger, {
    openapi: {
      info: { title: 'Skwelahan-Balay API', version: '1.0.0' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    },
  });
  api.setErrorHandler((error, _request, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    return reply.code(status >= 400 && status < 500 ? status : 500).send(status === 400 ? invalid : failed);
  });
  api.addHook('onSend', async (_request, reply) => { reply.header('Cache-Control', 'no-store'); });
  api.get('/healthz', { schema: { response: { 200: jsonSchema(z.object({ status: z.literal('ok'), developmentMode:z.boolean().optional() })) } } }, async () => ({ status: 'ok', ...(issueDemo ? {developmentMode:true} : {}) }));
  api.get('/openapi.json', { schema: { hide: true } }, async () => api.swagger());

  const strictRate = { rateLimit: { max: 6, timeWindow: '1 minute' } };
  if (pairing && !issueDemo) {
    const ticket = z.strictObject({code:z.string().regex(/^[a-f0-9]{64}$/)});
    api.post('/v1/pair',{config:strictRate,schema:{body:jsonSchema(ticket),response:{200:sessionResponse,403:problemResponse}}},async(req,reply)=>{
      const result=await pairing.redeem(ticket.parse(req.body).code);
      return result ?? reply.code(403).send(unauthorised);
    });
  }
  if (issueDemo) {
    api.post('/v1/development/session',{config:strictRate,schema:{response:{200:sessionResponse}}},issueDemo);
    api.addHook('onRequest',async (req,reply)=>{
      if (req.method==='POST' && ['/v1/setup','/v1/sessions','/v1/invitations','/v1/invitations/redeem'].includes(req.routeOptions.url ?? '')) {
        return reply.code(403).send(unauthorised);
      }
    });
  }
  api.post('/v1/setup', {
    config: strictRate, schema: { body: jsonSchema(bootstrapInput), response: { 201: sessionResponse, 400: problemResponse, 403: problemResponse } },
  }, async (request, reply) => {
    const input = bootstrapInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    const session = await application.bootstrap(input.data);
    return session ? reply.code(201).send(session) : reply.code(403).send(unauthorised);
  });
  api.post('/v1/sessions', {
    config: strictRate, schema: { body: jsonSchema(credentials), response: { 200: sessionResponse, 400: problemResponse, 401: problemResponse } },
  }, async (request, reply) => {
    const input = credentials.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    const session = await application.signIn(input.data.username, input.data.password, dummyHash);
    return session ? reply.send(session) : reply.code(401).send(unauthorised);
  });
  api.post('/v1/invitations/redeem', {
    config: strictRate, schema: { body: jsonSchema(redemptionInput), response: { 201: sessionResponse, 400: problemResponse, 403: problemResponse } },
  }, async (request, reply) => {
    const input = redemptionInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    const session = await application.redeem(input.data);
    return session ? reply.code(201).send(session) : reply.code(403).send(unauthorised);
  });

  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization ?? '')?.[1];
    const actor = token && await application.actor(token);
    if (token && actor) return { token, actor };
    await reply.code(401).send(unauthorised);
    return undefined;
  }

  api.delete('/v1/sessions/current', { schema: { security: secured } }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    await application.signOut(auth.actor, auth.token);
    return reply.code(204).send();
  });
  api.post('/v1/invitations', {
    schema: { security: secured, response: { 201: jsonSchema(z.object({ code: z.string(), expiresAt: z.string() })) } },
  }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (auth) return reply.code(201).send(await application.invite(auth.actor));
  });
  api.get('/v1/learners', {
    schema: { security: secured, response: { 200: jsonSchema(z.array(learnerResponse)) } },
  }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (auth) return application.listLearners(auth.actor);
  });
  api.post('/v1/learners', {
    schema: { security: secured, body: jsonSchema(learnerInput), response: { 201: jsonSchema(learnerResponse), 400: problemResponse } },
  }, async (request, reply) => {
    const auth = await authenticate(request, reply);
    if (!auth) return;
    const input = learnerInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send(invalid);
    return reply.code(201).send(await application.addLearner(auth.actor, input.data.displayName));
  });
  registerCurriculum(api, curriculum, authenticate);
  registerPlanner(api, planner, authenticate);
  registerResources(api, resources, authenticate);
  registerPortfolio(api, portfolio, authenticate);
  registerReports(api, generate, authenticate);
  registerSync(api, sync, authenticate);
  return api;
}
