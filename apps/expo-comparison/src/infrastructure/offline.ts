import * as SQLite from 'expo-sqlite';
import * as Secure from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { PortalError,type Session } from '../application/portal';
import { flush,type Queue,type Snapshot,type Work } from '../application/offline';
import { request } from './api';
import { journal } from './portfolio';

const protection={keychainAccessible:Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
const digest=(value:string)=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,value);
const pointer=async(s:Session)=>'offline.'+await digest(s.origin+s.token);
async function storage(session:Session,owner:string,create=false) {
  const scope=await digest(session.origin+owner);
  const db=await SQLite.openDatabaseAsync('offline-'+scope+'.db');
  await db.execAsync('CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const name='work.'+scope;
  let encoded=await Secure.getItemAsync(name);
  if(!encoded){
    if(!create||await db.getFirstAsync('SELECT 1 FROM work LIMIT 1'))throw new PortalError('storage');
    encoded=await (await Crypto.AESEncryptionKey.generate()).encoded('base64');
    await Secure.setItemAsync(name,encoded,protection);
  }
  const key=await Crypto.AESEncryptionKey.import(encoded,'base64');
  async function put(id:string,value:unknown){
    const sealed=await Crypto.aesEncryptAsync(new TextEncoder().encode(JSON.stringify({id,value})),key);
    await db.runAsync('INSERT OR REPLACE INTO work VALUES(?,?)',id,await sealed.combined('base64'));
  }
  async function open<T>(row:{id:string;payload:string}):Promise<T>{
    const bytes=await Crypto.aesDecryptAsync(Crypto.AESSealedData.fromCombined(row.payload),key);
    const decoded=JSON.parse(new TextDecoder().decode(bytes));
    if(decoded.id!==row.id)throw new PortalError('storage');
    return decoded.value;
  }
  const queue:Queue={
    async list(){
      const rows=await db.getAllAsync<{id:string;payload:string}>("SELECT * FROM work WHERE id!='snapshot' ORDER BY rowid");
      return Promise.all(rows.map(row=>open<Work>(row)));
    },
    save:work=>put(work.change.id,work),
    async remove(id){await db.runAsync('DELETE FROM work WHERE id=?',id);},
  };
  return {queue,put,async snapshot(){
    const row=await db.getFirstAsync<{id:string;payload:string}>("SELECT * FROM work WHERE id='snapshot'");
    return row?open<Snapshot>(row):undefined;
  }};
}
export async function cachedSnapshot(session:Session) {
  const saved=await Secure.getItemAsync(await pointer(session));
  if(!saved)return;
  const {owner,until}=JSON.parse(saved);
  if(!(until>Date.now()))return;
  return (await storage(session,owner)).snapshot();
}
export async function openQueue(session:Session,owner:string){
  return (await storage(session,owner)).queue;
}
export async function sync(session:Session) {
  try { return await synchronise(session); }
  catch(error) {
    if(error instanceof PortalError && error.kind==='unauthorised')await Secure.deleteItemAsync(await pointer(session));
    throw error;
  }
}
async function synchronise(session:Session) {
  const token=session.token;
  async function read(){
    const data=await request(session.origin,'/v1/sync',{token}) as Snapshot;
    if(!data||typeof data.owner!=='string'||!Array.isArray(data.learners)||!Array.isArray(data.lessons)||!Array.isArray(data.documents)||
      !data.learners.every(l=>typeof l.id==='string'&&typeof l.displayName==='string'&&Array.isArray(l.units)&&l.units.every(u=>typeof u==='string'))||
      !data.lessons.every(l=>typeof l.id==='string'&&typeof l.title==='string'&&typeof l.date==='string'&&typeof l.state==='string'&&Number.isInteger(l.revision)&&Number.isInteger(l.occurrenceRevision))||
      !data.documents.every(d=>typeof d==='string'))throw new PortalError('invalid');
    return data;
  }
  const first=await read();
  const {owner}=first;
  const store=await storage(session,owner,true);
  await store.put('snapshot',first);
  await Secure.setItemAsync(await pointer(session),JSON.stringify({owner,until:Date.now()+8*3600000}),protection);
  const pending=await store.queue.list();
  if(pending.some(w=>!w.conflict)){
    await flush(store.queue,async({change,sample})=>{
      await request(session.origin,'/v1/sync',{method:'POST',token,body:{owner,change}});
      if(sample){
        await journal(session,change.learner).attach(change.id,sample,()=>{},change.id);
        const preview=await request(session.origin,'/v1/learners/'+change.learner+'/portfolio/'+change.id+'/thumbnail',{token});
        if(!preview||typeof preview!=='object'||!('data' in preview)||!preview.data)throw new PortalError('invalid');
      }
    });
    const latest=await read();
    if(latest.owner!==owner)throw new PortalError('unauthorised');
    await store.put('snapshot',latest);
    return latest;
  }
  return first;
}
