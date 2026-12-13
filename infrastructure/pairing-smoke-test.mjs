// Isolated, empty synthetic database only.
import {randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
function issue(){
  const code=randomBytes(32).toString('hex');
  execFileSync(process.execPath,['dist/pair-ticket.js'],{input:createHash('sha256').update(code).digest('hex'),stdio:'pipe'});
  return {code};
}
const call=(path,body,token,method=body?'POST':'GET')=>fetch('http://127.0.0.1:3000/v1/'+path,{
  method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},
  body:JSON.stringify(body)
});
assert.equal((await call('learners')).status,401);
assert.equal((await call('pair',{code:'a'.repeat(64)})).status,403);
const ticket=issue();
const results=await Promise.all([call('pair',ticket),call('pair',ticket)]);
assert.deepEqual(results.map(r=>r.status).sort(),[200,403]);
const {token}=await results.find(r=>r.ok).json();
assert.equal((await call('learners',{displayName:'CHILD_A'},token)).status,201);
const second=await call('pair',issue());
assert.equal(second.status,200);
const device=(await second.json()).token;
assert.equal((await (await call('learners',undefined,device)).json()).length,1);
assert.equal((await call('sessions/current',undefined,token,'DELETE')).status,204);
assert.equal((await call('learners',undefined,token)).status,401);
assert.equal((await call('learners',undefined,device)).status,200);
console.log('PASS isolated pairing');
