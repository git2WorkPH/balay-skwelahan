import { useEffect,useMemo,useState } from 'react';
import { Alert,Image,Text,View } from 'react-native';
import * as Picker from 'expo-image-picker';
import * as Documents from 'expo-document-picker';
import { File,Paths } from 'expo-file-system';
import { VideoView,useVideoPlayer } from 'expo-video';
import type { Learner,Occurrence,Session } from '../application/portal';
import { blank,levels,matches,type Item } from '../domain/portfolio';
import { journal,type Sample } from '../infrastructure/portfolio';
import { Action,Field } from './components';
import { useTheme } from './theme';

export function Portfolio({session,learners}:{session:Session;learners:Learner[]}) {
  const [id,select]=useState(learners[0]?.id);
  const {styles}=useTheme();
  return <>
    <Text accessibilityRole="header" style={styles.heading}>Portfolio and assessments</Text>
    {!learners.length&&<Text style={styles.text}>Add a learner first.</Text>}
    {learners.map(l=><Action key={l.id} label={l.displayName} secondary={id!==l.id} selected={id===l.id} onPress={()=>select(l.id)}/>)}
    {id&&<Journal key={id} session={session} id={id}/>}
  </>;
}

function Playback({uri}:{uri:string}) {
  const player=useVideoPlayer(uri);
  return <VideoView player={player} style={{height:260}}/>;
}

export async function pick(source:'camera'|'library'|'worksheet'):Promise<Sample|undefined> {
  let uri:string;
  let kind:Sample['kind'];
  if(source==='worksheet'){
    const result=await Documents.getDocumentAsync({type:'application/pdf',copyToCacheDirectory:true});
    if(result.canceled)return;
    uri=result.assets[0]!.uri;
    kind='worksheet';
  } else {
    const camera=source==='camera';
    if(camera&&!(await Picker.requestCameraPermissionsAsync()).granted)throw new Error('permission');
    const options:Picker.ImagePickerOptions={mediaTypes:['images','videos'],quality:0.94,base64:true,exif:false};
    const result=await (camera?Picker.launchCameraAsync:Picker.launchImageLibraryAsync)(options);
    if(result.canceled)return;
    const asset=result.assets[0]!;
    uri=asset.uri;
    kind=asset.type==='video'?'video':'photo';
    if(kind==='photo'&&asset.base64)return {kind,data:asset.base64};
  }
  const file=new File(uri);
  if(!file.size||file.size>24*1024*1024)throw new Error('size');
  return {kind,data:await file.base64()};
}

function Journal({session,id}:{session:Session;id:string}) {
  const api=useMemo(()=>journal(session,id),[session,id]);
  const {styles}=useTheme();
  const [items,list]=useState<Item[]>([]);
  const [draft,set]=useState(blank);
  const [editing,edit]=useState<string>();
  const [search,searchFor]=useState('');
  const [units,options]=useState<{id:string;label:string}[]>([]);
  const [choosing,toggle]=useState(false);
  const [lessons,schedule]=useState<Occurrence[]>([]);
  const [busy,working]=useState(false);
  const [message,say]=useState('');
  const [active,select]=useState<string>();
  const [preview,show]=useState<string>();
  const [pending,hold]=useState<Sample>();
  function reset(){edit(undefined);set(blank());}
  async function run(work:()=>Promise<void>){
    if(busy)return;
    working(true);say('');
    try{await work();}
    catch{say('Could not finish. Check permissions, connection, file format and any changes from another parent.');}
    finally{working(false);}
  }
  async function refresh(){list(await api.list());options(await api.units());}
  useEffect(()=>{void run(refresh);},[api]);
  useEffect(()=>{
    let current=true;
    schedule([]);
    if(/^\d{4}-\d{2}-\d{2}$/.test(draft.date))void api.lessons(draft.date).then(x=>{if(current)schedule(x.occurrences);}).catch(()=>{if(current)say('Lessons unavailable for this date.');});
    return ()=>{current=false;};
  },[api,draft.date]);
  async function view(item:Item){
    const sample=await api.read(item.id);
    if(sample.kind==='video'){
      const file=new File(Paths.cache,'sample-'+Date.now()+'.mp4');
      file.create();
      file.write(sample.data,{encoding:'base64'});
      show(file.uri);
    }else show('data:image/jpeg;base64,'+sample.data);
    hold(undefined);
  }
  async function attach(item:Item,sample?:Sample){
    if(!sample)return;
    hold(sample);
    await api.attach(item.id,sample,n=>say('Uploading '+n+'%'));
    await view(item);
    say('Sample saved');
  }
  return <>
    <View style={styles.card}>
      <Text style={styles.heading}>{editing?'Edit evidence':'New evidence'}</Text>
      {([['date','Date (YYYY-MM-DD)'],['subject','Subject'],['objective','Learning objective (optional)'],['note','What did you observe?']] as const).map(([key,label])=>
        <Field key={key} label={label} value={draft[key]} editable={!busy} multiline={key==='note'} onChangeText={value=>set({...draft,[key]:value})}/>)}
      <Text style={styles.label}>Lesson</Text>
      <Action label={draft.lesson?'Clear linked lesson':'Unscheduled'} secondary={!!draft.lesson} onPress={()=>set({...draft,lesson:undefined})}/>
      {lessons.map(l=><Action key={l.id} label={l.title} secondary={draft.lesson!==l.id} onPress={()=>set({...draft,lesson:l.id})}/>)}
      <Action label={units.find(u=>u.id===draft.unit)?.label??(draft.unit?"Previous programme":"Link a unit and outcome")} secondary onPress={()=>toggle(!choosing)}/>
      {choosing&&<>
        <Text style={styles.description}>Active programme only. Mappings await human review.</Text>
        <Action label="No mapping" secondary onPress={()=>{set({...draft,unit:undefined});toggle(false);}}/>
        {units.map(u=><Action key={u.id} label={u.label} secondary onPress={()=>{set({...draft,unit:u.id});toggle(false);}}/>)}
      </>}
      <Text style={styles.label}>Assessment</Text>
      <View style={styles.row}>
        <Action label="No assessment" secondary={!!draft.level} onPress={()=>set({...draft,level:undefined})}/>
        {levels.map(level=><Action key={level} label={level} secondary={draft.level!==level} selected={draft.level===level} onPress={()=>set({...draft,level})}/>)}
      </View>
      <Action label={draft.reviewed?'Parent reviewed':'Mark reviewed'} secondary={!draft.reviewed} selected={draft.reviewed} onPress={()=>set({...draft,reviewed:!draft.reviewed})}/>
      <Action label={draft.include?'Included in future reports':'Include in future reports'} secondary={!draft.include} selected={draft.include} onPress={()=>set({...draft,include:!draft.include})}/>
      <Action label="Save entry" disabled={busy||!draft.note.trim()||!draft.subject.trim()} onPress={()=>void run(async()=>{await api.save(draft,editing);reset();await refresh();})}/>
      {editing&&<Action label="Cancel edit" secondary onPress={reset}/>}
      <Text style={styles.description}>Save first, then attach a work sample below.</Text>
      <Field label="Search evidence" value={search} onChangeText={searchFor}/>
      <Action label="Refresh" secondary disabled={busy} onPress={()=>void run(refresh)}/>
      {!!message&&<Text accessibilityRole="alert" style={styles.text}>{message}</Text>}
      {!items.length&&!busy&&<Text style={styles.text}>No entries yet.</Text>}
    </View>
    {items.filter(i=>matches(i,search)).map(i=><View key={i.id} style={styles.card}>
      <Text style={styles.heading}>{i.content.date} • {i.content.subject}</Text>
      <Text style={styles.text}>{[i.lessonTitle,i.unitLabel?i.unitLabel+" • Review pending":null,i.content.objective,i.content.note,i.content.level??'No assessment'].filter(Boolean).join('\n')}</Text>
      <Action label="Edit" secondary disabled={busy} onPress={()=>{edit(i.id);set({...i.content,lesson:i.lesson??undefined,revision:i.revision});}}/>
      <Action label="Delete" secondary disabled={busy} onPress={()=>Alert.alert('Delete entry and work sample?', 'This is permanent.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void run(async()=>{await api.remove(i);if(editing===i.id)reset();await refresh();})}])}/>
      <Action label="Work sample" disabled={busy} onPress={()=>{select(i.id);show(undefined);hold(undefined);void run(async()=>{try{await view(i);}catch{say('No sample available. Check the connection if one was saved.');}});}}/>
      {active===i.id&&(preview?(preview.startsWith('file:')?<Playback uri={preview}/>:<Image accessibilityLabel="Work sample" source={{uri:preview}} style={{height:250}} resizeMode="contain"/>):<>
        <Text style={styles.description}>One sample up to 24 MiB. PDF saves page one only. Use synthetic samples during testing.</Text>
        {(['camera','library','worksheet'] as const).map((source,index)=><Action key={source} label={['Take photo or record video','Choose photo or video','Choose PDF worksheet'][index]!} disabled={busy} onPress={()=>void run(async()=>attach(i,await pick(source)))}/>)}
        {pending&&<Action label="Retry upload" disabled={busy} onPress={()=>void run(()=>attach(i,pending))}/>}
      </>)}
    </View>)}
  </>;
}
