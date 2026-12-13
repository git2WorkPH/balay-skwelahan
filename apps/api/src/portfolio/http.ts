import type { FastifyInstance,FastifyReply,FastifyRequest } from 'fastify';
import type { Actor } from '../domain.js';
import { z } from 'zod';
import { scope,target,entry,edit,upload } from './domain.js';
import type { Portfolio } from './application.js';

type Auth = (req:FastifyRequest,reply:FastifyReply)=>Promise<{actor:Actor}|undefined>;
const schema = (s:z.ZodType)=>z.toJSONSchema(s,{target:'draft-7',io:'input'});
const security = [{bearer:[]}];
const path = '/v1/learners/:learner/portfolio';
const item = path+'/:id';
function result(reply:FastifyReply,ok:boolean) {
  return ok ? reply.code(204).send() : reply.code(409).send({code:'portfolio_conflict'});
}
export function registerPortfolio(api:FastifyInstance,app:Portfolio,authenticate:Auth) {
  api.get(path,{schema:{security,params:schema(scope)}},async(req,reply)=>{
    const auth = await authenticate(req,reply);
    if(auth) return app.store.list({...scope.parse(req.params),household:auth.actor.householdId});
  });
  api.get(path+"/units",{schema:{security,params:schema(scope)}},async(req,reply)=>{
    const auth=await authenticate(req,reply);
    if(auth) return app.store.units({...scope.parse(req.params),household:auth.actor.householdId});
  });
  api.post(path,{bodyLimit:16384,schema:{security,params:schema(scope),body:schema(entry)}},async(req,reply)=>{
    const auth = await authenticate(req,reply);
    if(!auth) return;
    const input = entry.safeParse(req.body);
    if(!input.success) return reply.code(400).send({code:'invalid_input'});
    return result(reply,await app.store.save({...scope.parse(req.params),household:auth.actor.householdId},input.data));
  });
  api.put(item,{bodyLimit:16384,schema:{security,params:schema(target),body:schema(edit)}},async(req,reply)=>{
    const auth = await authenticate(req,reply);
    if(!auth) return;
    const input = edit.safeParse(req.body);
    if(!input.success) return reply.code(400).send({code:'invalid_input'});
    const {revision,...body}=input.data;
    const {id,learner}=target.parse(req.params);
    return result(reply,await app.store.save({learner,household:auth.actor.householdId},body,{id,revision}));
  });
  api.delete(item+'/:revision',{schema:{security,params:schema(target.extend({revision:z.string().regex(/^[1-9][0-9]{0,8}$/)}))}},async(req,reply)=>{
    const auth=await authenticate(req,reply);
    if(auth) {
      const {id,learner,revision}=req.params as Record<'id'|'learner'|'revision',string>;
      return result(reply,await app.remove({id,learner,household:auth.actor.householdId},Number(revision)));
    }
  });
  api.put(item+'/media',{bodyLimit:526000,schema:{security,params:schema(target),body:schema(upload)}},async(req,reply)=>{
    const auth=await authenticate(req,reply);
    if(!auth) return;
    const part=upload.safeParse(req.body);
    if(!part.success) return reply.code(400).send({code:'invalid_input'});
    return result(reply,await app.attach({...target.parse(req.params),household:auth.actor.householdId},part.data));
  });
  for(const variant of ['media','thumbnail']) {
    api.get(item+'/'+variant,{schema:{security,params:schema(target)}},async(req,reply)=>{
      const auth=await authenticate(req,reply);
      if(!auth) return;
      const data=await app.read({...target.parse(req.params),household:auth.actor.householdId},variant==='thumbnail');
      if(!data) return reply.code(404).send({code:'missing'});
      return {kind:data[0]===255?'photo':'video',data:data.toString('base64')};
    });
  }
}
