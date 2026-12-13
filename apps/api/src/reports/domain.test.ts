import { expect, it } from 'vitest';
import { report, type Snapshot, type Filters } from './domain.js';
const unit = {subject:'Science', title:'Sort', objective:'Compare', mapping:{outcome:'TEST', edition:'Fixture',source:'local'}};
const filters: Filters = {kind:'Progress',term:'0',subject:'',notes:'no'};
const sample = {date:'2027-01-02',unit:'a:1:1',include:true,reviewed:true,note:'=PRIVATE',delivered:true};
const data: Snapshot = {revision:'a',stage:'Fixture',release:'Fixture',completed:1,activities:0,
  terms:[1,2].map(number=>({number,units:[unit]})),records:[sample]};
it('counts distinct planned outcomes without inferring assessment',()=>{
  const result = report(data,filters);
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toMatchObject({delivered:true,latest:'Unassessed',achieved:false});
  expect(report(data,{...filters,term:'2'}).rows[0]?.evidence).toBe(0);
});
it('excludes old revisions and distinguishes practice from past achievement',()=>{
  const records = [{...sample,unit:'old:1:1',level:'Mastered'}, {...sample,level:'Practising'}, {...sample,level:'Demonstrated'}];
  expect(report({...data,records},filters).rows[0]).toMatchObject({evidence:2,achieved:true,latest:'Practising'});
});
it('requires review, entry inclusion and explicit report selection and neutralises formulas',()=>{
  const selected: Filters = {...filters,notes:'yes',kind:'Renewal'};
  for(const result of [report(data,filters),report(data,{...selected,kind:'Coverage'}),
    ...[{include:false},{reviewed:false}].map(change=>report({...data,records:[{...sample,...change}]},selected))]){
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
  }
  expect(report(data,selected).csv).toContain("'=PRIVATE");
  expect(report(data,selected).lines.join(' ')).toContain('Next registration period');
});
