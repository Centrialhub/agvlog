import {expect,it} from 'vitest';
import {readTraceabilityRelated} from '@/lib/traceabilityPages';

it('bounds evidence IDs and reads past 1,000 rows without omitting the last proof',async()=>{
  const ids=Array.from({length:51},(_,i)=>String(i)),groups:string[][]=[],ranges:number[][]=[];
  const rows=await readTraceabilityRelated(ids,async(group,from,to)=>{
    groups.push(group);ranges.push([from,to]);
    const all=Array.from({length:group.includes('50')?1:1005},(_,i)=>({id:`${group[0]}-${i}`}));
    return {data:all.slice(from,to+1),error:null};
  },new AbortController().signal);
  expect(rows).toHaveLength(1006);expect(rows.at(-1)?.id).toBe('50-0');
  expect(groups.every(group=>group.length<=50)).toBe(true);expect(ranges).toContainEqual([1000,1199]);
});
