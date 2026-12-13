import { expect, it, vi } from 'vitest';
import { scanMac, pinnedRequest } from './mac-link';
const origin='https://192.168.0.2:8443';
const pin='b'.repeat(64);
const token='c'.repeat(64);
const send=vi.fn();
vi.mock('expo',()=>({requireNativeModule:()=>({
  scan:async()=>({origin,pin,code:'a'.repeat(64)}),send
})}));
it('keeps the scanned pin for later calls and propagates trust failures',async()=>{
  send.mockResolvedValueOnce({status:'200',body:JSON.stringify({token})});
  expect(await scanMac()).toEqual({origin,pin,token});
  send.mockRejectedValueOnce(new Error('trust'));
  await expect(pinnedRequest(origin,'/v1/learners','GET',token,'')).rejects.toThrow('trust');
  expect(send).toHaveBeenLastCalledWith(origin,pin,'/v1/learners','GET',token,'');
});
