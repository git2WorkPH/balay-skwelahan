import { expect,it } from 'vitest';
import { diagnostic,runtime } from './startup.js';
it('requires a private restricted runtime and setup file',()=>{
  const env={DATABASE_URL:'postgresql://homelearn_app@db/homelearn',SETUP_CODE_FILE:'synthetic'};
  expect(runtime(env).file).toBe('synthetic');
  expect(()=>runtime({})).toThrow();
  for(const url of ['postgresql://homelearn@db/homelearn',env.DATABASE_URL+'?user=admin','postgresql://homelearn_app@external.invalid/homelearn']){
    expect(()=>runtime({...env,DATABASE_URL:url})).toThrow();
  }
});
it('never reflects sensitive driver messages',()=>{
  for(const stage of ['configuration','setup','database','routes','listen'] as const)
    expect(diagnostic(stage,{message:'PRIVATE',code:'PRIVATE'})).not.toContain('PRIVATE');
  expect(diagnostic('database',{code:'28P01'})).toContain('authentication');
  expect(diagnostic('setup',{code:'EACCES'})).toContain('readable');
});
