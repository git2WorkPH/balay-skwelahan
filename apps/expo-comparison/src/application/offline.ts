import { PortalError } from './portal';

export type Snapshot = {
  owner:string; learners:{id:string;displayName:string;units:string[]}[];
  lessons:{id:string;learner:string;title:string;date:string;state:string;revision:number;occurrenceRevision:number}[];
  documents:string[];
};
export type Work = {
  change:{id:string;learner:string;date:string} & (
    {kind:'journal';subject:string;note:string;level?:string} |
    {kind:'complete';participation:string;revision:number;occurrenceRevision:number}
  );
  sample?:{kind:'photo'|'video'|'worksheet';data:string};
  conflict?:boolean;
};
export interface Queue {
  list():Promise<Work[]>;
  save(work:Work):Promise<void>;
  remove(id:string):Promise<void>;
}
export async function flush(queue:Queue,send:(work:Work)=>Promise<void>) {
  for(const work of await queue.list()){
    if(work.conflict)continue;
    try{await send(work);}
    catch(error){
      if(!(error instanceof PortalError)||error.kind!=='conflict')throw error;
      await queue.save({...work,conflict:true});
      continue;
    }
    await queue.remove(work.change.id);
  }
}
