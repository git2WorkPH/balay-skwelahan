import { z } from 'zod';
import { approaches, catalogueRelease, subjects, templateRelease } from './catalogue.js';
import { kindergarten, yearThree } from './templates.js';

const note = z.string().trim().max(1600).default('');
export const planInput = z.object({
  yearLevel: z.union([z.literal(0), z.literal(3)]),
  mode: z.enum(['guided', 'independent']).default('guided'),
  approach: z.enum(approaches).default('Flexible'),
  weeks: z.array(z.number().int().min(1).max(16)).length(4),
  daysPerWeek: z.number().int().min(1).max(7).default(5),
  christianEducation: z.boolean().default(false),
  deschoolingWeeks: z.number().int().min(0).max(12).default(0),
  strengths: note,
  needs: note,
  goals: note,
  learningEnvironment: note,
  supervision: note,
  assessment: note,
  resources: note,
  communityActivities: note,
  recordKeeping: note,
  subjectNotes: z.array(z.string().trim().max(500)).length(6).optional(),
  expectedRevision: z.uuid().optional(),
}).strict();

export type PlanInput = z.output<typeof planInput>;

const weeklySteps = [
  'Begin with an example and invite the learner to explain what they notice.',
  'Model the activity together, then practise with one new example.',
  'Repeat using different materials, a new example or an interest chosen by the learner.',
  'Ask the learner to show the skill independently or explain their reasoning.',
  'Review a sample together and choose a next step.',
];

const approachPrompts: Record<PlanInput['approach'], string> = {
  Structured: 'Use a short demonstration, guided practice and a closing review.',
  Flexible: 'Move activities across the week to suit the learner’s pace.',
  'Project-based': 'Tie activities to a shared question and collect work towards a finished project.',
  'Interest-led': 'Let the learner choose a topic or material while keeping the objective visible.',
  'Charlotte Mason-inspired': 'Use short sessions, close observation and a brief oral narration.',
  'Montessori-inspired': 'Offer concrete materials and invite independent practice after a demonstration.',
  Hybrid: 'Choose which activities need direct instruction and which can be explored independently.',
  Custom: 'Use the parent’s chosen teaching approach and the individual learning notes.',
};

export function generatePlan(input: Omit<PlanInput, 'expectedRevision'>) {
  const units = input.yearLevel === 0 ? kindergarten : yearThree;
  return {
    jurisdiction: 'NSW', academicYear: 2027, catalogueRelease, templateRelease,
    stage: input.yearLevel === 0 ? 'Early Stage 1' : 'Stage 2',
    reviewStatus: 'mapping_review_pending',
    settings: input,
    optionalSubjects: input.christianEducation ? ['Christian education'] : [],
    approachPrompt: approachPrompts[input.approach],
    deschoolingNote: input.deschoolingWeeks > 0
      ? 'Plan this period with the parent and review how the full learning program will meet NSW requirements.'
      : null,
    terms: units.map((term, index) => ({
      number: index + 1,
      units: term.map(([title, objective, outcome, activity, evidence], subjectIndex) => {
        const subject = subjects[subjectIndex]!;
        return {
          subject: subject.name, title, objective, mapping: { outcome, ...subject },
          activity, evidence, minutes: input.yearLevel === 0 ? 20 : 35,
          customNote: input.subjectNotes?.[subjectIndex] ?? '',
        };
      }),
      weeks: Array.from({ length: input.weeks[index]! }, (_, week) => ({
        number: week + 1,
        focus: weeklySteps[Math.min(weeklySteps.length - 1, Math.floor(week * weeklySteps.length / input.weeks[index]!))]!,
        days: Array.from({ length: input.daysPerWeek }, (_, day) => ({
          number: day + 1,
          activities: input.mode === 'guided' ? term.flatMap(([title, , , activity, evidence], subjectIndex) =>
            (subjectIndex + week) % input.daysPerWeek === day ? [{
              subject: subjects[subjectIndex]!.name, title, activity, evidence,
            }] : [],
          ) : [],
        })),
      })),
    })),
  };
}

export type Plan = ReturnType<typeof generatePlan>;
