import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {encrypt,decrypt} from './recovery.mjs';
test('authenticated backup rejects damage and wrong passwords',()=>{
  const key=randomBytes(32),data=Buffer.from('synthetic');
  const bytes=encrypt(data,key);
  assert.deepEqual(decrypt(bytes,key),data);
  assert.throws(()=>decrypt(bytes,randomBytes(32)));
  bytes[39]^=1;
  assert.throws(()=>decrypt(bytes,key));
});
