import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../domain.js';
import type { Synchronise } from './application.js';
import { command } from './domain.js';

const input=z.strictObject({owner:z.uuid(),change:command});
type Auth=(req:FastifyRequest,reply:FastifyReply)=>Promise<{actor:Actor}|undefined>;
export function registerSync(api:FastifyInstance,sync:Synchronise,authenticate:Auth) {
  const security=[{bearer:[]}];
  api.get('/v1/sync',{schema:{security}},async(req,reply)=>{
    const auth=await authenticate(req,reply);
    if(auth)return sync.read(auth.actor);
  });
  api.post('/v1/sync',{bodyLimit:16384,schema:{security,body:z.toJSONSchema(input,{target:'draft-7',io:'input'})}},async(req,reply)=>{
    const auth=await authenticate(req,reply);
    if(!auth)return;
    const parsed=input.safeParse(req.body);
    if(!parsed.success)return reply.code(400).send({code:'invalid_input'});
    return await sync.submit(auth.actor,parsed.data.owner,parsed.data.change)
      ? reply.code(204).send() : reply.code(409).send({code:'review_required'});
  });
}
