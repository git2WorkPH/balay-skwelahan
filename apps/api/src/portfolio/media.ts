import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { MediaStorage } from './application.js';
import type { Target, Chunk } from './domain.js';
import { chunkSize } from './domain.js';

const run = promisify(execFile);
const options = { timeout: 60000, maxBuffer: 32768 };
const folder = (t: Target) => join('/private-media',t.household.toLowerCase(),t.learner.toLowerCase(),t.id.toLowerCase());
async function size(path:string) {
  try { return (await stat(path)).size; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0; throw error; }
}

async function normalise(dir:string,kind:Chunk['kind'],source:string) {
  const bytes = await readFile(source);
  const video = kind === 'video';
  if (kind === 'worksheet') {
    if (!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))) return false;
    await run('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to','2048','-jpeg',source,join(dir,'clean')],options);
  } else {
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    if (video ? bytes.toString('ascii',4,8) !== 'ftyp' : !jpeg && !png) return false;
    const args = ['-nostdin','-v','error','-xerror','-y','-max_alloc','134217728','-protocol_whitelist','file',
      '-f',video?'mov':jpeg?'jpeg_pipe':'png_pipe','-threads','2','-i',source,'-map','0:V:0','-map_metadata','-1','-map_chapters','-1','-threads','2'];
    await run('ffmpeg',[...args,...(video ?
      ['-map','0:a:0?','-c:a','aac','-c:v','libx264','-pix_fmt','yuv420p','-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-fs','24000000',join(dir,'clean.mp4')] :
      ['-frames:v','1','-q:v','2',join(dir,'clean.jpg')])],options);
  }
  const clean = join(dir,video?'clean.mp4':'clean.jpg');
  const length = await size(clean);
  if (!length || length >= 24000000) return false;
  await run('ffmpeg',['-nostdin','-v','error','-y','-i',clean,'-vf','scale=240:-1','-frames:v','1',join(dir,'thumb.jpg')],options);
  await rename(clean,join(dir,'ready'));
  return true;
}

export function localMedia(): MediaStorage {
  const busy = new Set<string>();
  // Keep interrupted source uploads out of the persistent, sanitised volume.
  const transfers = new Map<string,{key:string;timer:NodeJS.Timeout}>();
  function discard(dir:string) {
    clearTimeout(transfers.get(dir)?.timer);
    transfers.delete(dir);
    return rm(join('/tmp', 'portfolio-'+dir.split('/').at(-1)),{force:true});
  }
  return {
    async append(t,part) {
      const dir = folder(t);
      if (busy.has(dir) || busy.size >= 2) return false;
      busy.add(dir);
      const path = join('/tmp','portfolio-'+t.id.toLowerCase());
      try {
        await mkdir(dir,{recursive:true,mode:0o700});
        const key = part.kind + ":" + part.transfer;
        const receipt = join(dir,'receipt');
        if (await size(join(dir,'ready'))) return await readFile(receipt,'utf8') === key;
        const data = Buffer.from(part.data,'base64');
        const current = transfers.get(dir);
        if (part.index && current?.key !== key) return false;
        if (!current && transfers.size >= 4) return false;
        if (current?.key === key && await size(path) === (part.index+1)*chunkSize && !part.last) {
          return (await readFile(path)).subarray(part.index*chunkSize).equals(data);
        }
        if (part.index && await size(path) !== part.index * chunkSize) return false;
        clearTimeout(current?.timer);
        const timer = setTimeout(()=>{ void discard(dir).catch(()=>{}); },300000);
        timer.unref();
        transfers.set(dir,{key,timer});
        await writeFile(path,data,{mode:0o600,flag:part.index?'a':'w'});
        if (!part.last) return true;
        try {
          await writeFile(receipt,key,{mode:0o600});
          return await normalise(dir,part.kind,path);
        } finally { await discard(dir); }
      } catch { return false; }
      finally { busy.delete(dir); }
    },
    async read(t,preview) {
      const dir = folder(t);
      if (!await size(join(dir,'ready'))) return undefined;
      return readFile(join(dir,preview?'thumb.jpg':'ready'));
    },
    async purge(t) {
      await discard(folder(t));
      await rm(folder(t),{recursive:true,force:true});
    },
  };
}
