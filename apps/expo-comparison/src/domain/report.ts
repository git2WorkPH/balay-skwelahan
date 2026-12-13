export type Report = {
  heading: string; summary: string[]; subjects: string[]; lines: string[]; csv: string;
  rows: { subject:string; outcome:string; latest:string; units:string[]; gaps:string[];
    edition:string; source:string; evidence:number; delivered:boolean; achieved:boolean }[];
};
function strings(value:unknown): value is string[] {
  return Array.isArray(value) && value.every(v=>typeof v==='string');
}
export function parseReport(value:unknown): Report {
  if (value && typeof value==='object' && 'heading' in value && typeof value.heading==='string' &&
    'csv' in value && typeof value.csv==='string' && 'lines' in value && strings(value.lines) &&
    'subjects' in value && strings(value.subjects) && 'summary' in value && strings(value.summary) &&
    'rows' in value && Array.isArray(value.rows) && value.rows.every(row=>row &&
      strings([row.subject,row.outcome,row.latest,row.edition,row.source]) && strings(row.units) &&
      strings(row.gaps) && Number.isInteger(row.evidence) && typeof row.delivered==='boolean' && typeof row.achieved==='boolean')) {
    return {heading:value.heading,csv:value.csv,lines:value.lines,subjects:value.subjects,summary:value.summary,rows:value.rows};
  }
  throw new Error('Invalid report');
}

export function reportHTML(lines:string[]) {
  const escaped = lines.map(line=>line.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'));
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>body{font:12pt -apple-system;margin:32px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45}</style></head><body>'+escaped.join('\n')+'</body></html>';
}
