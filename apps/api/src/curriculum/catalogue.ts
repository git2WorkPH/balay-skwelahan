export const catalogueRelease = 'NSW-primary-2027.1';
export const templateRelease = 'original-primary-2027.1';

const nesa = 'https://curriculum.nsw.edu.au/learning-areas';
export const subjects = [
  { name: 'English', edition: 'English K–10 (2022)', source: nesa + '/english/english-k-10-2022/outcomes' },
  { name: 'Mathematics', edition: 'Mathematics K–10 (2022)', source: nesa + '/mathematics/mathematics-k-10-2022/outcomes' },
  { name: 'Science and Technology', edition: 'Science and Technology K–6 (2024)', source: nesa + '/science/science-and-technology-k-6-2024/outcomes' },
  { name: 'Human Society and its Environment', edition: 'Human Society and its Environment K–6 (2024)', source: nesa + '/hsie/hsie-k-6-2024/outcomes' },
  { name: 'Creative Arts', edition: 'Creative Arts K–6 (2024)', source: nesa + '/creative_arts/creative-arts-k-6-2024/outcomes' },
  { name: 'Personal Development, Health and Physical Education', edition: 'PDHPE K–6 (2024)', source: nesa + '/pdhpe/pdhpe-k-6-2024/outcomes' },
] as const;

const stages = ['Early Stage 1', 'Stage 1', 'Stage 1', 'Stage 2', 'Stage 2', 'Stage 3', 'Stage 3'];
export const primaryYears = stages.map((stage, yearLevel) => ({
  yearLevel, stage, label: yearLevel === 0 ? 'Kindergarten' : 'Year ' + yearLevel,
  levelOfDetail: yearLevel === 0 || yearLevel === 3 ? 'annual_draft' : 'roadmap',
}));

export const approaches = ['Structured', 'Flexible', 'Project-based', 'Interest-led', 'Charlotte Mason-inspired', 'Montessori-inspired', 'Hybrid', 'Custom'] as const;

export const roadmaps: Record<number, string[]> = {
  1: ['Read and retell short texts', 'Represent tens and ones', 'Observe changes in familiar materials', 'Compare places and memories', 'Create patterns in movement and sound', 'Practise safe and cooperative play'],
  2: ['Write and revise short explanations', 'Develop additive and grouping strategies', 'Measure and record observations', 'Study change in a local place', 'Plan a short audience presentation', 'Adapt movement to simple challenges'],
  4: ['Compare perspectives and revise arguments', 'Extend multiplicative reasoning and fractions', 'Compare results of fair tests', 'Interpret maps and historical sources', 'Develop performance and visual techniques', 'Evaluate inclusive game rules'],
  5: ['Organise evidence in extended texts', 'Connect fractions, decimals and percentages', 'Plan investigations and justify designs', 'Compare geographic and historical evidence', 'Create and refine work for an audience', 'Evaluate strategies for wellbeing and teamwork'],
  6: ['Compare how texts communicate viewpoints', 'Apply proportional and spatial reasoning', 'Explain limitations of data and models', 'Assess sources on change and community', 'Curate and critique a portfolio of works', 'Plan inclusive participation and reflect on safety'],
};
