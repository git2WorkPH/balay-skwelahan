export type Unit = {
  subject: string; title: string; objective: string;
  mapping: { outcome: string; edition: string; source: string };
};
export type Evidence = {
  unit?: string; date: string; note: string; include: boolean; reviewed: boolean;
  level?: string; delivered: boolean;
};
export type Snapshot = {
  revision: string | null; stage: string; release: string;
  terms: { number: number; units: Unit[] }[]; records: Evidence[];
  completed: number; activities: number;
};
export type Filters = {
  term: string; subject: string; notes: string;
  kind: 'Progress' | 'Coverage' | 'Portfolio' | 'Renewal';
};
export function csvCell(value: string) {
  const clean = value.replace(/[\r\n\t]/g, ' ');
  return '"' + (/^\s*[=+@-]/.test(clean) ? "'" : '') + clean.replaceAll('"','""') + '"';
}
const demonstrated = (e: Evidence) => e.level === 'Demonstrated' || e.level === 'Mastered';

export function report(data: Snapshot, filters: Filters) {
  const { term, subject, notes, kind } = filters;
  const all = data.terms.flatMap(t => t.units.map((unit, i) => ({
    ...unit, term: t.number, key: data.revision + ':' + t.number + ':' + (i + 1),
  })));
  const subjects = [...new Set(all.map(u => u.subject))];
  const selected = all.filter(u => (term === '0' || String(u.term) === term) && (!subject || u.subject === subject));
  const groups = new Map<string, typeof selected>();
  for (const unit of selected) {
    const key = [unit.subject,unit.mapping.edition,unit.mapping.outcome].join('|');
    const group = groups.get(key) ?? [];
    group.push(unit);
    groups.set(key, group);
  }
  const rows = [...groups.values()].flatMap(units => {
    const first = units[0];
    if (!first) return [];
    const entries = data.records.filter(e => units.some(u => u.key === e.unit));
    const assessed = entries.filter(e => e.level);
    const latest = assessed[0]?.level;
    const delivered = entries.some(e => e.delivered);
    const achieved = assessed.some(demonstrated);
    const gaps = [
      ...(!delivered ? ['No linked completion'] : []),
      ...(!latest ? ['No assessment'] : []),
      ...(!entries.length ? ['No evidence'] : []),
      ...(latest && latest !== 'Demonstrated' && latest !== 'Mastered' ? ['Review for practice'] : []),
    ];
    return [{
      subject: first.subject, ...first.mapping, delivered, achieved, latest: latest ?? 'Unassessed',
      evidence: entries.length, gaps,
      units: units.map(u => 'T' + u.term + ' • ' + u.title + ' — ' + u.objective),
    }];
  });
  const period = term === '0' ? 'Annual' : 'Term ' + term;
  const heading = kind + ' • 2027 • ' + period + ' • ' + (subject || 'All subjects');
  const warning = 'Parent-prepared draft • Candidate mappings pending review • No official compliance score or approval';
  const summary = [
    data.revision ? data.stage + ' • ' + data.release : 'No active 2027 programme. Activate a reviewed draft to see coverage.',
    rows.length + ' distinct planned outcomes • ' + rows.filter(r => r.delivered).length + ' with linked completion',
    rows.filter(r => r.latest !== 'Unassessed').length + ' assessed • ' + rows.filter(r => r.achieved).length + ' ever demonstrated • ' + rows.filter(r => r.evidence).length + ' with written evidence',
    'Counts cover selected active units only. Term means programme term. Delivery requires an explicit portfolio link to a completed lesson.',
  ];
  if (!subject && term === '0') {
    summary.push('2027 calendar • ' + data.completed + ' completed lessons • ' + data.activities + ' additional activity records');
    summary.push(data.records.filter(e => !all.some(u => u.key === e.unit)).length + ' entries outside active mappings');
  }
  const lines = [heading, warning, ...summary];
  const table = [[heading, warning], ...summary.map(s => [s])];
  if (kind !== 'Portfolio') {
    table.push(['Subject','Outcome','Edition','Source','Units','Linked completion','Latest assessment','Ever demonstrated','Evidence','Follow-up']);
    for (const r of rows) {
      const status = [r.delivered ? 'Recorded' : 'Missing',r.latest,r.achieved ? 'Yes' : 'No',String(r.evidence),r.gaps.join(' • ')];
      table.push([r.subject,r.outcome,r.edition,r.source,r.units.join(' | '),...status]);
      lines.push('', r.subject + ' • ' + r.outcome, ...r.units,
        'Delivery: ' + status[0] + ' • Latest: ' + r.latest + ' • Ever demonstrated: ' + status[2] + ' • Evidence: ' + r.evidence,
        ...r.gaps, r.edition + ' • ' + r.source);
    }
  }
  if (kind !== 'Coverage') {
    lines.push('', 'Selected portfolio entries');
    table.push(['Date','Unit','Assessment','Reviewed note']);
    const samples = data.records.filter(e => notes === 'yes' && e.reviewed && e.include &&
      ((!subject && term === '0') || selected.some(u => u.key === e.unit)));
    if (!samples.length) lines.push('No reviewed notes selected.');
    for (const e of samples) {
      const u = selected.find(u => u.key === e.unit);
      const fields = [e.date,u ? u.title + ' • ' + u.mapping.outcome : 'Outside active mappings',e.level ?? 'Unassessed',e.note];
      lines.push(fields.join(' • '));
      table.push(fields);
    }
  }
  if (kind === 'Renewal') {
    const prompts = ['Previous programme and changes: __________','Selected work samples to present privately: __________',
      'Achievements and further practice: __________','Next registration period and proposed programme: __________',
      'Resources, supervision and monitoring: __________','Parent review and date: __________'];
    lines.push('', 'Renewal preparation', ...prompts);
    table.push(...prompts.map(p => [p]));
  }
  return { heading, summary, subjects, rows, lines, csv: table.map(row => row.map(csvCell).join(',')).join('\r\n') };
}
