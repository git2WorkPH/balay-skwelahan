// Local maintenance only. Secrets enter through stdin. Never log Docker output or archive contents.
import {execFileSync} from 'node:child_process';
import {createCipheriv,createDecipheriv,randomBytes,scryptSync} from 'node:crypto';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const limit=256*1024*1024;
const magic=Buffer.from('SKBALAY1');
const derive=(password,salt)=>scryptSync(password,salt,32,{N:65536,r:8,p:1,maxmem:128*1024*1024});
function check(value){if(!value)throw new Error('Verification failed');}
export function encrypt(payload,password){
  check(password.length>=16&&payload.length<=limit);
  const salt=randomBytes(16),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',derive(password,salt),iv);
  cipher.setAAD(magic);
  return Buffer.concat([magic,salt,iv,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
}
export function decrypt(bytes,password){
  check(bytes.length>52&&bytes.length<=limit+52&&bytes.subarray(0,8).equals(magic));
  const cipher=createDecipheriv('aes-256-gcm',derive(password,bytes.subarray(8,24)),bytes.subarray(24,36));
  cipher.setAAD(magic);
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(36,-16)),cipher.final()]);
}
function docker(args,input){
  return execFileSync('docker',args,{input,maxBuffer:limit,stdio:['pipe','pipe','pipe'],timeout:180000});
}
const text=(...args)=>docker(args).toString().trim();
const inspect=(id,format)=>text('inspect','--format',format,id);
function local() {
  const endpoint = (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) ||
    text('context','inspect','--format','{{.Endpoints.docker.Host}}');
  check(endpoint.startsWith('unix://'));
}
const query="SELECT lower(household_id::text||'/'||learner_id::text||'/'||id::text) FROM portfolio_entry ORDER BY 1";
const ids=(db,user,name)=>text('exec',db,'psql','-XAt','-v','ON_ERROR_STOP=1','-U',user,'-d',name,'-c',query);
function checkMedia(media,entries){
  const files=execFileSync('tar',['-tf','-'],{input:media,stdio:['pipe','pipe','pipe'],maxBuffer:limit}).toString().trim().split('\n');
  const owners=new Set(entries.split('\n'));
  const paths=new Set(files.map(f=>f.replace(/^\.\//,'')));
  for(const path of paths){
    if(path===''||path==='.')continue;
    check(/^(?:[a-f0-9-]{36}\/){1,3}$/.test(path)||/^(?:[a-f0-9-]{36}\/){3}(?:ready|thumb\.jpg|receipt)$/.test(path));
    if(path.endsWith('/'))continue;
    const folder=path.slice(0,path.lastIndexOf('/'));
    check(owners.has(folder)&&paths.has(folder+'/ready')&&paths.has(folder+'/thumb.jpg'));
  }
}
export function backup(db,api,user,name,file,password){
  local();
  check(inspect(api,'{{.State.Status}}')==='exited');
  const entries=ids(db,user,name);
  const dump=docker(['exec',db,'pg_dump','-U',user,'-d',name,'-Fc','--no-owner','--no-acl','--exclude-table-data=parent_session','--exclude-table-data=parent_invitation']);
  const media=docker(['cp',api+':/private-media/.','-']);
  check(inspect(api,'{{.State.Status}}')==='exited'&&entries===ids(db,user,name));
  checkMedia(media,entries);
  const header=Buffer.alloc(8);
  const index=Buffer.from(entries);
  header.writeUInt32BE(dump.length);header.writeUInt32BE(index.length,4);
  const bytes=encrypt(Buffer.concat([header,dump,index,media]),password);
  writeFileSync(file,bytes,{flag:'wx',mode:0o600});
  verify(file,password);
}
export function verify(file,password){
  check(statSync(file).size<=limit+52);
  const data=decrypt(readFileSync(file),password);
  const split=8+data.readUInt32BE(0),end=split+data.readUInt32BE(4);
  check(end<data.length&&data.toString('ascii',8,13)==='PGDMP');
  const entries=data.toString('utf8',split,end);
  const media=data.subarray(end);
  checkMedia(media,entries);
  return {dump:data.subarray(8,split),entries,media};
}
export function restore(file,password){
  local();
  const {dump,entries,media}=verify(file,password);
  const prefix='skwelahan-recovery-'+randomBytes(8).toString('hex');
  const db=prefix+'-db',storage=prefix+'-media';
  const volume=prefix+'-database';
  let started=false;
  try {
    text('image','inspect','postgres:18','--format','{{.Id}}');
    text('run','--pull=never','-d','--name',db,'--network','none','--mount','type=volume,src='+volume+',dst=/var/lib/postgresql',
      '-e','POSTGRES_USER=homelearn','-e','POSTGRES_DB=homelearn','--entrypoint','sh','postgres:18','-ec','export POSTGRES_PASSWORD=$(head -c 32 /dev/urandom | base64); exec docker-entrypoint.sh postgres -c listen_addresses=');
    started=true;
    let ready=false;
    for(let i=0;i<60&&!ready;i++){
      try{ready=text('exec',db,'cat','/proc/1/comm')==='postgres'&&text('exec',db,'pg_isready','-U','homelearn','-d','homelearn').includes('accepting connections');}
      catch{ready=false;}
      if(!ready)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,500);
    }
    check(ready);
    docker(['exec','-i',db,'pg_restore','-U','homelearn','-d','homelearn','--single-transaction','--no-owner','--no-acl'],dump);
    check(entries===ids(db,'homelearn','homelearn'));
    docker(['run','--pull=never','-i','--network','none','--mount','type=volume,src='+storage+',dst=/restore',
      '--entrypoint','sh','postgres:18','-ec','tar -xf - -C /restore --no-same-owner && chown -R 1000:1000 /restore && chmod 700 /restore'],media);
    const restored=docker(['run','--pull=never','--network','none','--mount','type=volume,src='+storage+',dst=/restore,readonly',
      '--entrypoint','tar','postgres:18','-C','/restore','-cf','-','.']);
    checkMedia(restored,entries);
    const listing=bytes=>execFileSync('tar',['-tf','-'],{input:bytes,stdio:['pipe','pipe','pipe']}).toString().split('\n').map(p=>p.replace(/^\.\//,'')).filter(p=>p.endsWith('/ready')||p.endsWith('/thumb.jpg')).sort();
    check(JSON.stringify(listing(media))===JSON.stringify(listing(restored)));
    // Compare each restored sample independently of the archive entry order.
    const members=bytes=>execFileSync('tar',['-tf','-'],{input:bytes,stdio:['pipe','pipe','pipe']}).toString().split('\n').filter(p=>p&&!p.endsWith('/')).sort();
    const original=members(media),copy=members(restored);
    check(original.length===copy.length);
    const extract=(bytes,member)=>execFileSync('tar',['-xOf','-',member],{input:bytes,stdio:['pipe','pipe','pipe'],maxBuffer:limit});
    for(let i=0;i<original.length;i++){
      check(original[i].replace(/^\.\//,'')===copy[i].replace(/^\.\//,''));
      check(extract(media,original[i]).equals(extract(restored,copy[i])));
    }
    return prefix;
  } finally {if(started)text('stop',db);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const [action,file]=process.argv.slice(2);
    check(file&&['backup','verify','restore'].includes(action)&&!process.stdin.isTTY);
    const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
    check(password.length>=16);
    if(action==='backup'){
      local();
      const db=text('compose','ps','-q','db'),api=text('compose','ps','-aq','api');
      check([db,api].every(id=>/^[a-f0-9]{12,64}$/.test(id)));
      backup(db,api,'homelearn','homelearn',file,password);
    }else if(action==='verify')verify(file,password);
    else console.log('Isolated recovery prefix:',restore(file,password));
    console.log('Recovery operation verified.');
  }catch{console.error('Operation failed. Check local Docker, maintenance state, archive, size and passphrase.');process.exitCode=1;}
}
