import { useEffect,useRef,useState } from 'react';
import { Alert,Text,View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { PortalError,type Session } from '../application/portal';
import type { Work,Snapshot } from '../application/offline';
import { sync,openQueue,cachedSnapshot } from '../infrastructure/offline';
import { blank,levels } from '../domain/portfolio';
import { pick } from './Portfolio';
import { Action,Field } from './components';
import { useTheme } from './theme';

export function Offline({session}:{session:Session}) {
  const {styles}=useTheme();
  const [data,display]=useState<Snapshot>();
  const [pending,list]=useState<Work[]>([]);
  const [message,say]=useState('Opening offline workspace…');
  const [learner,select]=useState('');
  const [draft,set]=useState(blank);
  const [sample,attach]=useState<Work['sample']>();
  const [busy,working]=useState(false);
  const lock=useRef(false);
  const [details,toggle]=useState(false);

  async function run(action:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;working(true);
    try{await action();}
    catch(error){
      if(error instanceof PortalError&&error.kind==='unauthorised'){
        display(undefined);list([]);say('Sign in again to synchronise.');
      }else say('Unable to finish. Check connection, permissions and device storage.');
    }finally{lock.current=false;working(false);}
  }
  async function show(snapshot:Snapshot){
    const queue=await openQueue(session,snapshot.owner);
    const items=await queue.list();
    display(snapshot);list(items);
    select(current=>current||snapshot.learners[0]?.id||'');
    return items;
  }
  async function refresh(){
    await run(async()=>{
      const cached=await cachedSnapshot(session);
      if(cached)await show(cached);
      else {display(undefined);list([]);}
      try{
        const items=await show(await sync(session));
        say(items.length?'Review pending changes':'Online • up to date');
      }catch(error){
        if(!(error instanceof PortalError)||error.kind!=='connection')throw error;
        say(cached?'Offline • showing saved work':'Connect once to save a local copy.');
      }
    });
  }
  useEffect(()=>{
    void refresh();
    const timer=setInterval(()=>void refresh(),30000);
    return ()=>clearInterval(timer);
  },[session]);
  async function save(work:Work){
    if(!data)return;
    await run(async()=>{
      const queue=await openQueue(session,data.owner);
      await queue.save(work);
      if(work.change.kind==='journal'&&work.conflict===undefined){set(blank());attach(undefined);}
      list(await queue.list());say('Saved on this device.');
    });
  }
  const profile=data?.learners.find(l=>l.id===learner);
  const validDate=/^\d{4}-\d{2}-\d{2}$/.test(draft.date)&&Number.isFinite(Date.parse(draft.date))&&new Date(draft.date).toISOString().slice(0,10)===draft.date;
  return <>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>2027 • Offline learning</Text>
      <Text accessibilityLiveRegion="polite" style={styles.text}>{message} • Pending: {pending.length}</Text>
      <Text style={styles.description}>Automatic retry while open. Sign back in with the same parent account to recover pending work.</Text>
      <Action label="Sync now" disabled={busy} onPress={()=>void refresh()}/>
      {data?.learners.map(l=><Action key={l.id} label={l.displayName} selected={learner===l.id} secondary={learner!==l.id}
        disabled={busy||!!draft.note||!!sample} onPress={()=>select(l.id)}/>)}
    </View>
    {data&&profile&&<>
      <View style={styles.card}>
        <Field label="Learning date (YYYY-MM-DD)" value={draft.date} onChangeText={date=>set({...draft,date})}/>
        <Field label="Subject" maxLength={100} value={draft.subject} onChangeText={subject=>set({...draft,subject})}/>
        <Field label="Observation" multiline maxLength={2000} value={draft.note} onChangeText={note=>set({...draft,note})}/>
        <View style={styles.row}>
          <Action label="No assessment" secondary={!!draft.level} onPress={()=>set({...draft,level:undefined})}/>
          {levels.map(level=><Action key={level} label={level} selected={draft.level===level} secondary={draft.level!==level} onPress={()=>set({...draft,level})}/>)}
        </View>
        {(['camera','library'] as const).map(source=><Action key={source} disabled={busy} label={source==='camera'?'Capture photo or video':'Select photo or video'}
          onPress={()=>void run(async()=>{const result=await pick(source);if(result)attach(result);})}/>)}
        {sample&&<Action secondary label={'Remove draft '+sample.kind} onPress={()=>attach(undefined)}/>}
        <Action label="Save to queue" disabled={busy||!draft.subject.trim()||!draft.note.trim()||!validDate} onPress={()=>{
          if(sample&&sample.data.length>33554432){say('Sample exceeds 24 MiB.');return;}
          void save({change:{id:randomUUID(),kind:'journal',learner,date:draft.date,subject:draft.subject,note:draft.note,level:draft.level},sample});
        }}/>
      </View>
      {data.lessons.filter(l=>l.learner===learner).map(l=><View key={l.id} style={styles.card}>
        <Text style={styles.text}>{l.date} • {l.title} • {l.state}</Text>
        {l.state!=='completed'&&<Action label={'Complete on '+draft.date} disabled={busy||!validDate||pending.some(w=>w.change.kind==='complete'&&w.change.participation===l.id)}
          onPress={()=>void save({change:{id:randomUUID(),kind:'complete',date:draft.date,learner,participation:l.id,revision:l.revision,occurrenceRevision:l.occurrenceRevision}})}/>}
      </View>)}
      <Action label="Active programme and 2027 renewal checklist" secondary onPress={()=>toggle(!details)}/>
      {details&&<Text style={styles.text}>{['Mappings pending review',...profile.units,...data.documents].join('\n\n')}</Text>}
      {pending.map(w=>{
        const change=w.change;
        return <View key={change.id} style={styles.card}>
          <Text style={styles.label}>{data.learners.find(l=>l.id===change.learner)?.displayName??'Learner'}</Text>
          <Text style={styles.text}>{change.date} • {change.kind==='journal'?change.note:data.lessons.find(l=>l.id===change.participation)?.title??'Lesson'}</Text>
          {w.conflict&&<>
            <Text style={styles.error}>Review the server copy. No automatic overwrite.</Text>
            <Action label="Retry unchanged" disabled={busy} onPress={()=>void save({...w,conflict:false})}/>
            <Action label="Keep server version" secondary disabled={busy} onPress={()=>Alert.alert('Discard local change and attachment?',undefined,[
              {text:'Cancel',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>void run(async()=>{
                const queue=await openQueue(session,data.owner);await queue.remove(change.id);list(await queue.list());
              })}])}/>
          </>}
        </View>;
      })}
    </>}
  </>;
}
