export const levels = ['Not introduced','Introduced','Developing','Practising','Demonstrated','Mastered'] as const;
export type Note = {
  date:string;subject:string;objective:string;note:string;level?:typeof levels[number];
  reviewed:boolean;include:boolean;unit?:string;lesson?:string;revision?:number;
};
export type Item = {id:string;revision:number;content:Note;lesson:string|null;lessonTitle:string|null;unitLabel?:string|null};
export function blank():Note {
  return {date:new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
    subject:'',objective:'',note:'',reviewed:false,include:false};
}
export function matches(item:Item,query:string) {
  const c=item.content;
  return [c.date,c.subject,c.objective,c.note,c.level,item.lessonTitle,item.unitLabel].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}
export function chunks(base64:string) {
  const length=524288;
  if(!base64 || base64.length>64*length) throw new Error('size');
  return Array.from({length:Math.ceil(base64.length/length)},(_,index)=>({
    index,last:(index+1)*length>=base64.length,data:base64.slice(index*length,(index+1)*length)
  }));
}
