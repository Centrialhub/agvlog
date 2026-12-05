import {expect,it} from 'vitest';
import {loadNoteOutcomeDate} from '@/lib/loads/loadNoteOutcomeDate';
it('uses the audited current result before stale metadata and formats in São Paulo',()=>{
 expect(loadNoteOutcomeDate({occurred_at:'2026-12-05T01:15:00Z'},{delivery_at:'2020-01-01T00:00:00Z'}).value).toBe('2026-12-04T22:15');
});
it('preserves day precision without manufacturing an hour',()=>{
 expect(loadNoteOutcomeDate({occurred_at:'2026-12-04T03:00:00Z',delivery_date:'2026-12-04',delivery_date_precision:'day'},{})).toMatchObject({type:'date',value:'2026-12-04'});
});
it('supports both legacy aliases and non-delivery results without using photo clocks',()=>{
 expect(loadNoteOutcomeDate(null,{delivered_at:'2026-12-04T20:00:00Z'}).value).toBe('2026-12-04T17:00');
 expect(loadNoteOutcomeDate(null,{ne_at:'2026-12-04T21:00:00Z'}).value).toBe('2026-12-04T18:00');
 expect(loadNoteOutcomeDate(null,{captured_at:'2026-12-04T21:00:00Z'}).value).toBe('');
 expect(loadNoteOutcomeDate({occurred_at:'invalid'},{}).value).toBe('');
});
