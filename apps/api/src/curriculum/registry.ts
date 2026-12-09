const base = 'https://www.nsw.gov.au/education-and-training/home-schooling';
const requirements = base + '/requirements-home-schooling';
const legacy = 'https://www.nsw.gov.au/sites/default/files/2022-09/guidelines-for-home-schooling-in-nsw.pdf';

const items = [
  ['NSW-02', 'Applicable NESA curriculum', 'Show how the plan covers all six mandatory primary learning areas.', '/fact-sheets/minimum-curriculum-requirements-and-guidance-about-timing'],
  ['NSW-03', 'Individual learning and environment', 'Describe learning needs, sufficient learning time, useful resources and where learning will occur.', '/learning-and-curriculum'],
  ['NSW-04', 'Supervision, records and progress', 'Explain how a parent will supervise learning and record delivery, progress and achievement.', '/learning-and-curriculum'],
  ['NSW-05', 'Separate application for each child', 'Prepare any applicable identity, address or guardianship evidence for the official application. Keep those documents outside this app.', '/applying-for-registration'],
  ['NSW-06', 'Authorised Person visit', 'Prepare the learning plan, resources and learning space. Review the relevant guidance on child sighting and contact the Department about exceptions.', '/ap-and-registration'],
  ['NSW-07', 'Renewal preparation', 'For renewal, prepare records of the learning delivered, progress and the proposed next plan.', '/period-of-registration'],
] as const;

export function registrationChecklist(applicationDate: string, kind: 'initial' | 'renewal') {
  const current = applicationDate >= '2027-01-01';
  return {
    applicationDate, kind, release: current ? 'NSW-R27-v1' : 'NSW-G26',
    effectiveFrom: current ? '2027-01-01' : undefined,
    lastVerified: '2026-12-09',
    officialApplication: base,
    items: items
      .filter(([id]) => id !== 'NSW-07' || kind === 'renewal')
      .map(([id, title, detail, path]) => ({ id, title, detail, source: current ? requirements + path : legacy })),
  };
}
