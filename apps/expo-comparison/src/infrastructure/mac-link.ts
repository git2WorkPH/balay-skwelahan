import { localAddress } from '../domain/local-address';
import type { Session } from '../application/portal';

type NativeLink = {
  scan():Promise<{origin:string;pin:string;code:string}>;
  send(origin:string,pin:string,path:string,method:string,token:string,body:string):Promise<{status:string;body:string}>;
};
const native = async()=> (await import('expo')).requireNativeModule<NativeLink>('MacLink');
const pins = new Map<string,string>();
const valid=(value:string)=>/^[0-9a-f]{64}$/.test(value);

export function bind(session:Session){
  if(session.pin){
    if(!valid(session.pin)||localAddress(session.origin)!==session.origin)throw new Error('Invalid pairing');
    pins.set(session.origin,session.pin);
  }
}
export async function pinnedRequest(origin:string,path:string,method:string,token:string,body:string){
  const pin=pins.get(origin);
  if(!pin)return undefined;
  const result=await (await native()).send(origin,pin,path,method,token,body);
  const status=Number(result.status);
  return {status,ok:status>=200&&status<300,json:async()=>JSON.parse(result.body)};
}
export async function scanMac():Promise<Session>{
  const link=await native();
  const {origin,pin,code}=await link.scan();
  if(localAddress(origin)!==origin||!valid(pin)||!valid(code))throw new Error('Invalid pairing');
  const result=await link.send(origin,pin,'/v1/pair','POST','',JSON.stringify({code}));
  if(result.status!=='200')throw new Error('Pairing rejected');
  const {token}=JSON.parse(result.body);
  if(typeof token!=='string'||!valid(token))throw new Error('Invalid session');
  const session={origin,token,pin};
  bind(session);
  return session;
}
