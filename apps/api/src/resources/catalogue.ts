import type { Resource } from './domain.js';

export interface ResourceProvider {
  list(): readonly Resource[];
}

const phet = {
  provider: 'PhET Interactive Simulations', kind: 'interactive', cost: 'free', account: 'none',
  verifiedOn: '2026-12-09', status: 'verified', outcomes: [],
  licence: 'Link only. Consult https://phet.colorado.edu/en/licensing for reuse terms.',
  accessibility: 'Interactive browser simulation. Check the individual simulation for accessibility features.',
} satisfies Omit<Resource, "id" | "title" | "subject" | "description" | "objective" | "url">;

const resources: readonly Resource[] = [
  {
    ...phet, id: '70100000-11eb-4aa0-8d3c-000000000001',
    title: 'Number Play', subject: 'Mathematics', stage: 'Early Stage 1', year: 0,
    description: 'Explore collections and connect the number of objects to a numeral.',
    objective: 'Count objects and connect quantities to numerals.',
    url: 'https://phet.colorado.edu/en/simulations/number-play',
  },
  {
    ...phet, id: '70100000-11eb-4aa0-8d3c-000000000002',
    title: 'Fractions: Intro', subject: 'Mathematics', stage: 'Stage 2', year: 3,
    description: 'Compare representations of fractions using visual models.',
    objective: 'Represent and compare fractions.',
    url: 'https://phet.colorado.edu/en/simulations/fractions-intro',
  },
  {
    ...phet, id: '70100000-11eb-4aa0-8d3c-000000000003',
    title: 'Balancing Act', subject: 'Science and Technology', stage: 'Stage 2', year: 3,
    description: 'Try different positions and masses on a simulated balance.',
    objective: 'Predict and observe how the position of a mass changes a balance.',
    url: 'https://phet.colorado.edu/en/simulations/balancing-act',
  },
  {
    id: '70100000-11eb-4aa0-8d3c-000000000004', provider: 'NASA',
    title: 'NASA Learning Resources for Students', subject: 'Science and Technology',
    description: 'Browse space and engineering activities. Check the access terms of individual linked activities.',
    objective: 'Explore space and ask questions about observations.',
    url: 'https://www.nasa.gov/learning-resources/for-kids-and-students/',
    kind: 'teaching_guide', cost: 'free', account: 'none', status: 'verified', verifiedOn: '2026-12-09',
    outcomes: [], licence: 'Link only. Check terms for each linked activity.',
    accessibility: 'Formats and accessibility vary by linked activity.',
  },
  {
    id: '70100000-11eb-4aa0-8d3c-000000000005', provider: 'Home Education Association',
    title: 'HEA Free Resources directory', subject: 'Multiple subjects',
    description: 'Browse the HEA directory and confirm prices and access at the originating provider.',
    objective: '', url: 'https://www.hea.edu.au/free', kind: 'teaching_guide',
    cost: 'free', account: 'none', status: 'verified', verifiedOn: '2026-12-09',
    outcomes: [], licence: 'Link only. Directory reuse rights have not been verified.',
    accessibility: 'Formats and accessibility vary across linked providers.',
  },
];

export const curatedProvider: ResourceProvider = { list: () => resources };
