import {expect,it} from 'vitest';
import {driverLoadSections} from '@/lib/driver/driverLoadSections';
import type {DriverLoadHistoryItem} from '@/lib/driver/driverLoadHistory';
const item=(id:string,date:string,status='planned')=>({id,created_at:date,scheduled_load_at:null,status}) as DriverLoadHistoryItem;
it('separates recent work, older unfinished work and terminal history without losing items',()=>{
 const items=[item('old','2026-12-01T12:00:00Z','in_transit'),item('done','2026-12-01T12:00:00Z','delivered'),item('new','2026-12-08T12:00:00Z'),item('newer','2026-12-09T12:00:00Z')];
 const result=driverLoadSections(items,new Date('2026-12-08T15:00:00Z'));
 expect(result.current.map(i=>i.id)).toEqual(['newer','new']);expect(result.previous.map(i=>i.id)).toEqual(['old']);expect(result.history.map(i=>i.id)).toEqual(['done']);
 expect(driverLoadSections(items,new Date('2026-12-08T15:00:00Z'),'previous').history.map(i=>i.id)).toEqual(['done']);
 expect(driverLoadSections(items,new Date('2026-12-08T15:00:00Z'),'current').history).toEqual([]);
});
