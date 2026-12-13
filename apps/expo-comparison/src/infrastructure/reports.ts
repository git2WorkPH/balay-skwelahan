import { File, Paths } from 'expo-file-system';
import { printToFileAsync } from 'expo-print';
import { shareAsync } from 'expo-sharing';
import type { Session } from '../application/portal';
import { parseReport, reportHTML, type Report } from '../domain/report';
import { request } from './api';

export async function fetchReport(session:Session, id:string, query:string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Invalid learner');
  return parseReport(await request(session.origin,'/v1/learners/'+id+'/reports?'+query,{token:session.token}));
}
export async function exportReport(report:Report, format:'PDF'|'CSV') {
  if (format==='PDF') {
    const {uri} = await printToFileAsync({html:reportHTML(report.lines)});
    await shareAsync(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf'});
    return;
  }
  const file = new File(Paths.cache,'report-'+Date.now()+'.csv');
  file.create();
  file.write(report.csv);
  await shareAsync(file.uri,{mimeType:'text/csv',UTI:'public.comma-separated-values-text'});
}
