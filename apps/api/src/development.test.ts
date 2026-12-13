import {expect,it,vi} from 'vitest';
import {developmentDatabase,seedDevelopment} from './development.js';
import {buildHttp} from './http.js';
import {HouseholdApplication,type HouseholdStore} from './application.js';
import {security} from './security.js';
import {randomUUID} from 'node:crypto';

it('refuses mixed development and household configuration',()=>{
  const env={NODE_ENV:'development',DEVELOPMENT_MODE:'true',DEMO_PASSWORD:'a'.repeat(64)};
  expect(developmentDatabase({})).toBeUndefined();
  expect(developmentDatabase({...env,DEVELOPMENT_MODE:'false'})).toBeUndefined();
  expect(new URL(developmentDatabase(env)??'').hostname).toBe('demo-db');
  for(const unsafe of [{NODE_ENV:'production'},{DATABASE_URL:'configured'},{SETUP_CODE_FILE:'configured'},{APP_DATABASE_URL:'configured'}]){
    expect(()=>developmentDatabase({...env,...unsafe})).toThrow();
  }
});

it('seeds drafts only on a fresh household and issues temporary authenticated sessions',async()=>{
  const actor={parentId:randomUUID(),householdId:randomUUID()};
  const learners:{id:string;displayName:string}[]=[];
  const sessions=new Set<string>();
  const store:HouseholdStore={
    bootstrap:vi.fn().mockResolvedValueOnce(actor).mockResolvedValue(undefined),
    async createLearner(_,displayName){const learner={id:randomUUID(),displayName};learners.push(learner);return learner;},
    async createSession(_,digest){sessions.add(digest);},
    async findActor(digest){return sessions.has(digest)?actor:undefined;},
    async revokeSession(_,digest){sessions.delete(digest);},
    async listLearners(){return learners;},
    findParent:vi.fn(),createInvite:vi.fn(),redeemInvite:vi.fn(),
  };
  const save=vi.fn().mockResolvedValue('saved');
  const issuer=await seedDevelopment(store,security,{save});
  expect(save.mock.calls.map(call=>call[2].yearLevel)).toEqual([0,3]);
  await expect(seedDevelopment(store,security,{save})).rejects.toThrow('fresh');
  const app=new HouseholdApplication(store,security,security.newToken());
  // Unused feature dependencies are never invoked by these routes.
  const unused={} as never;
  for(const demo of [false,true]){
    const server=await buildHttp(app,'',unused,unused,unused,unused,unused,unused,demo?issuer:undefined);
    try{
      const probe=await server.inject('/healthz');
      expect(probe.json().developmentMode).toBe(demo?true:undefined);
      expect((await server.inject('/v1/learners')).statusCode).toBe(401);
      const session=await server.inject({method:'POST',url:'/v1/development/session',payload:{}});
      expect(session.statusCode).toBe(demo?200:404);
      if(!demo)continue;
      const headers={authorization:'Bearer '+session.json().token};
      expect((await server.inject({url:'/v1/learners',headers})).json()).toEqual(learners);
      expect((await server.inject({method:'POST',url:'/v1/invitations',headers})).statusCode).toBe(403);
      expect((await server.inject({method:'DELETE',url:'/v1/sessions/current',headers})).statusCode).toBe(204);
      expect((await server.inject({url:'/v1/learners',headers})).statusCode).toBe(401);
    }finally{await server.close();}
  }
});
