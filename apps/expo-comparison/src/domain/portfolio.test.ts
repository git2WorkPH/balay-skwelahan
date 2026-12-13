import {expect,it} from 'vitest';
import {blank,chunks,matches} from './portfolio';
it('keeps assessment and report inclusion opt-in',()=>{
  const content=blank();
  expect(content.level).toBeUndefined();
  expect(content.include).toBe(false);
  expect(content.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(matches({content:{...content,subject:'Science'},id:'sample',revision:1,lesson:null,lessonTitle:null},'SCI')).toBe(true);
});
it('preserves base64 across aligned upload boundaries',()=>{
  const data='AAAA'.repeat(131073);
  const parts=chunks(data);
  expect(parts.map(p=>p.last)).toEqual([false,true]);
  expect(parts.map(p=>p.data).join('')).toBe(data);
  expect(()=>chunks('')).toThrow();
});
