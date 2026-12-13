import {describe,it,expect,vi} from 'vitest';
import {entry,upload,validChunk,chunkSize} from './domain.js';
import {Portfolio} from './application.js';

const observation={date:'2027-03-01',subject:'Science',objective:'Compare',note:'Sorted objects',reviewed:false,include:false};
const part={kind:'photo' as const,index:0,last:true,data:'YWJj',transfer:'synthetic-test'};
describe('learner portfolio',()=>{
  it('does not infer a level from an observation',()=>{
    expect(entry.parse(observation).level).toBeUndefined();
    expect(entry.safeParse({...observation,level:'Completed'}).success).toBe(false);
    expect(entry.parse({...observation,level:'Developing'}).level).toBe('Developing');
  });
  it('rejects invalid dates, empty notes and injected ownership',()=>{
    for(const change of [{date:'2027-02-29'},{note:'  '},{household:'other'}])
      expect(entry.safeParse({...observation,...change}).success).toBe(false);
  });
  it('bounds and validates chunks',()=>{
    expect(upload.safeParse({...part,index:64}).success).toBe(false);
    expect(upload.safeParse({...part,data:'!!??'}).success).toBe(false);
    expect(validChunk({...part,last:false})).toBe(false);
    expect(validChunk({...part,last:false,data:Buffer.alloc(chunkSize).toString('base64')})).toBe(true);
  });
  it('never touches files for inaccessible or stale records',async()=>{
    const files={read:vi.fn(),append:vi.fn(),purge:vi.fn()};
    const app=new Portfolio({units:vi.fn(),exists:async()=>false,remove:async()=>false,save:vi.fn(),list:vi.fn()},files);
    const t={household:'A',learner:'B',id:'C'};
    expect(await app.read(t,false)).toBeUndefined();
    expect(await app.attach(t,part)).toBe(false);
    expect(await app.remove(t,1)).toBe(false);
    for(const call of Object.values(files)) expect(call).not.toHaveBeenCalled();
  });
});
it('compiles portfolio schemas and rejects anonymous access',async()=>{
  const {default:Fastify}=await import('fastify');
  const {registerPortfolio}=await import('./http.js');
  const api=Fastify();
  const store={units:vi.fn(),exists:vi.fn(),remove:vi.fn(),save:vi.fn(),list:vi.fn()};
  registerPortfolio(api,new Portfolio(store,{append:vi.fn(),read:vi.fn(),purge:vi.fn()}),async(_,reply)=>{reply.code(401).send();return undefined;});
  const res=await api.inject({method:'GET',url:'/v1/learners/00000000-0000-4000-8000-000000000001/portfolio'});
  expect(res.statusCode).toBe(401);
  expect(store.list).not.toHaveBeenCalled();
  await api.close();
});
