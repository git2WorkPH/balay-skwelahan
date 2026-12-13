import { PortalError } from "../application/portal";
import type { Session } from '../application/portal';
import type { Item,Note } from '../domain/portfolio';
import { chunks,levels } from '../domain/portfolio';
import { request,localAPI } from './api';

export type Sample={kind:'photo'|'video'|'worksheet';data:string};
const uuid=(s:unknown):s is string=>typeof s==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
function isItem(value:unknown):value is Item {
  if(!value || typeof value!=='object') return false;
  const {id,revision,lesson,lessonTitle,content:c}=value as Item;
  return (typeof (value as Item).unitLabel==="string"||(value as Item).unitLabel==null)&&uuid(id)&&Number.isInteger(revision)&&(lesson===null||uuid(lesson))&&(lessonTitle===null||typeof lessonTitle==='string')&&!!c&&
    [c.date,c.subject,c.objective,c.note].every(v=>typeof v==='string')&&typeof c.include==='boolean'&&typeof c.reviewed==='boolean'&&
    (c.level==null||levels.includes(c.level));
}
export function journal(session:Session,learnerId:string) {
  if(!uuid(learnerId)) throw new Error('invalid learner');
  const base='/v1/learners/'+learnerId+'/portfolio';
  const call=(suffix='',method='GET',body?:object)=>request(session.origin,base+suffix,{method,token:session.token,body});
  return {
    async units(){
      const rows=await call("/units");
      if(!Array.isArray(rows)||!rows.every(r=>typeof r?.id==="string"&&typeof r.label==="string")) throw new Error("invalid units");
      return rows as {id:string;label:string}[];
    },
    async list(){
      const rows=await call();
      if(!Array.isArray(rows)||!rows.every(isItem)) throw new Error('invalid response');
      return rows;
    },
    lessons:(date:string)=>localAPI.week(session,{from:date,to:date,learnerId}),
    save:(note:Note,id?:string)=>id?call('/'+id,'PUT',note):call('','POST',note),
    remove:(item:Item)=>call('/'+item.id+'/'+item.revision,'DELETE'),
    async attach(id:string,sample:Sample,progress:(n:number)=>void,operation?:string){
      const parts=chunks(sample.data);
      const transfer=operation??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      for(const part of parts){
        for(let attempt=0;;attempt++){
          try { await call("/"+id+"/media","PUT",{...part,transfer,kind:sample.kind}); break; }
          catch(error){
            if(!(error instanceof PortalError)||error.kind!=="connection"||attempt>=2)throw error;
            await new Promise(resolve=>setTimeout(resolve,(attempt+1)*1000));
          }
        }
        progress(Math.round((part.index+1)*100/parts.length));
      }
    },
    async read(id:string){
      const data=await call('/'+id+'/media') as Sample;
      if(!data||!['photo','video'].includes(data.kind)||typeof data.data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.data)) throw new Error('invalid sample');
      return data;
    }
  };
}
