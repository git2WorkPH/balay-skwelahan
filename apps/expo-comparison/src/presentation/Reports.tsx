import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Learner, Session } from '../application/portal';
import type { Report } from '../domain/report';
import { fetchReport, exportReport } from '../infrastructure/reports';
import { Action } from './components';
import { useTheme } from './theme';

export function Reports({session, learners}:{session:Session;learners:Learner[]}) {
  const [id,select]=useState(learners[0]?.id);
  const {styles}=useTheme();
  return <>
    <Text accessibilityRole="header" style={styles.heading}>Progress and reports</Text>
    {!learners.length && <Text style={styles.text}>Add a learner first.</Text>}
    {learners.map(l=><Action key={l.id} label={l.displayName} selected={id===l.id} secondary={id!==l.id} onPress={()=>select(l.id)}/>)}
    {id && <Dashboard key={id} id={id} session={session}/>}
  </>;
}

function Dashboard({session,id}:{session:Session;id:string}) {
  const {styles}=useTheme();
  const [kind,choose]=useState('Progress');
  const [subject,filter]=useState('');
  const [term,period]=useState('0');
  const [notes,include]=useState(false);
  const [gaps,limit]=useState(false);
  const [expanded,expand]=useState('');
  const [preview,show]=useState(false);
  const [refresh,reload]=useState(0);
  const [error,warn]=useState('');
  const [busy,working]=useState(false);
  const [loaded,set]=useState<{query:string;data:Report}>();
  const query=new URLSearchParams({kind,term,subject,notes:notes&&kind!=='Coverage'?'yes':'no'}).toString();
  const report=loaded?.query===query?loaded.data:undefined;
  useEffect(()=>{
    let current=true;
    warn('');show(false);expand('');set(undefined);
    void fetchReport(session,id,query).then(data=>{if(current)set({query,data});})
      .catch(()=>{if(current)warn('Report unavailable. Check your connection and refresh.');});
    return ()=>{current=false;};
  },[session,id,query,refresh]);
  async function save(format:'CSV'|'PDF') {
    if(!report||busy)return;
    working(true);warn('');
    try{await exportReport(report,format);}
    catch{warn('Could not prepare this file.');}
    finally{working(false);}
  }
  return <>
    <View style={styles.card}>
      <Text style={styles.heading}>2027 • Parent-prepared draft</Text>
      <View style={styles.row}>
        {['Progress','Coverage','Portfolio','Renewal'].map(k=><Action key={k} label={k} secondary={kind!==k} selected={kind===k} onPress={()=>{choose(k);include(false);}}/>)}
      </View>
      <View style={styles.row}>
        {['0','1','2','3','4'].map(t=><Action key={t} label={t==='0'?'Annual':'Term '+t} secondary={term!==t} selected={term===t} onPress={()=>period(t)}/>)}
      </View>
      <View style={styles.row}>
        {['',...(report?.subjects??[])].map(s=><Action key={s} label={s||'All subjects'} selected={subject===s} secondary={subject!==s} onPress={()=>filter(s)}/>)}
      </View>
      {kind!=='Coverage'&&<Action label={notes?'Reviewed notes included':'Include reviewed notes marked for reports'} secondary={!notes} selected={notes} onPress={()=>include(!notes)}/>}
      <Action label="Refresh" secondary onPress={()=>reload(refresh+1)}/>
      {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!report&&!error&&<ActivityIndicator accessibilityLabel="Preparing report"/>}
    </View>
    {report&&<>
      <View style={styles.card}>
        <Text style={styles.heading}>{report.heading}</Text>
        <Text style={styles.description}>Candidate mappings pending review. No official compliance score.</Text>
        {report.summary.map(s=><Text key={s} style={styles.text}>{s}</Text>)}
        <Action label={gaps?'Show all outcomes':'Show gaps only in this view'} secondary onPress={()=>limit(!gaps)}/>
        <Action label={preview?'Close preview':'Preview and export'} onPress={()=>show(!preview)}/>
      </View>
      {preview&&<View style={styles.card}>
        <Text style={styles.text}>{report.lines.join('\n')}</Text>
        <Text style={styles.description}>Use Save to Files and select a private local folder. Media is excluded.</Text>
        <Action label="Export PDF" disabled={busy} onPress={()=>void save('PDF')}/>
        <Action label="Export CSV" disabled={busy} onPress={()=>void save('CSV')}/>
      </View>}
      {report.rows.filter(r=>!gaps||r.gaps.length).map(r=>{
        const key=r.subject+r.edition+r.outcome;
        return <View key={key} style={styles.card}>
          <Action label={r.subject+' • '+r.outcome} secondary onPress={()=>expand(expanded===key?'':key)}/>
          <Text style={styles.text}>{r.latest} • Evidence entries: {r.evidence}</Text>
          {!!r.gaps.length&&<Text style={styles.description}>{r.gaps.join(' • ')}</Text>}
          {expanded===key&&<Text style={styles.text}>{[r.delivered?'Linked completion':'No linked completion',r.achieved?'Previously demonstrated':'No recorded demonstration',...r.units,r.edition,r.source].join('\n')}</Text>}
        </View>;
      })}
    </>}
  </>;
}
