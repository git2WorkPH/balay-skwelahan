import {expect,it,vi} from 'vitest';
import {Synchronise} from './application.js';
import {command} from './domain.js';
const id='00000000-0000-4000-8000-000000000001';
const input={id,learner:id,date:'2027-03-02',kind:'journal',note:'Test',subject:'Reading'};
it('rejects stale parent scope before storage',async()=>{
  const store={snapshot:vi.fn(),apply:vi.fn()};
  const sync=new Synchronise(store,[]);
  expect(await sync.submit({parentId:id,householdId:id},'other',command.parse(input))).toBe(false);
  expect(store.apply).not.toHaveBeenCalled();
});
it('does not accept injected export permissions or unversioned completion',()=>{
  expect(command.safeParse({...input,include:true}).success).toBe(false);
  expect(command.safeParse({...input,kind:'complete'}).success).toBe(false);
  expect(command.safeParse({...input,note:'   '}).success).toBe(false);
});
