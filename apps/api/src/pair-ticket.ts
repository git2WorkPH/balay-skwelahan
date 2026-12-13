// Local invocation via docker compose exec -T only. Input is a SHA-256 digest.
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
async function issue() {
  const digest=readFileSync(0,'utf8').trim();
  if (process.env.DEVELOPMENT_MODE==='true'||!/^[a-f0-9]{64}$/.test(digest)) throw new Error();
  const dir='/tmp/skwelahan-pair';
  await mkdir(dir,{recursive:true,mode:0o700});
  await writeFile(dir+'/'+digest,String(Date.now()+120000),{flag:'wx',mode:0o600});
}
issue().catch(()=>{process.exitCode=1;});
