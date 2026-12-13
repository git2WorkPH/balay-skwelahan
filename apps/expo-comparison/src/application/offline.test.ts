import {expect,it,vi} from 'vitest';
import {flush,type Work} from './offline';
import {PortalError} from './portal';
const work:Work={change:{kind:'journal',date:'2027-01-01',learner:'test',subject:'Test',note:'Synthetic',id:'first'}};
function queue(){
  return {list:async()=>[work,{...work,change:{...work.change,id:'second'}}],remove:vi.fn(),save:vi.fn()};
}
it('preserves unacknowledged work after loss of connection',async()=>{
  const q=queue();
  await expect(flush(q,async()=>{throw new PortalError('connection');})).rejects.toThrow();
  expect(q.remove).not.toHaveBeenCalled();
});
it('parks conflicts and sends independent work',async()=>{
  const q=queue();
  await flush(q,async w=>{if(w.change.id==='first')throw new PortalError('conflict');});
  expect(q.save).toHaveBeenCalledWith({...work,conflict:true});
  expect(q.remove.mock.calls).toEqual([['second']]);
});
