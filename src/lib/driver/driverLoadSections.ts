import {startOfWeek,subWeeks} from 'date-fns';
import type {DriverLoadHistoryItem} from './driverLoadHistory';
export function driverLoadSections(items:DriverLoadHistoryItem[],now=new Date(),historyWeek='all'){
 const start=startOfWeek(now,{weekStartsOn:1}).getTime();
 const previous=startOfWeek(subWeeks(now,1),{weekStartsOn:1}).getTime();
 const result={current:[] as DriverLoadHistoryItem[],previous:[] as DriverLoadHistoryItem[],history:[] as DriverLoadHistoryItem[]};
 for(const item of items){
  const date=new Date(item.scheduled_load_at||item.created_at).getTime();
  const terminal=['delivered','cancelled','returned','refused','failed'].includes(item.status);
  if(terminal){
   if(historyWeek==='all'||(historyWeek==='current'&&date>=start)||(historyWeek==='previous'&&date>=previous&&date<start))result.history.push(item);
  }else if(date>=start)result.current.push(item);
  else result.previous.push(item);
 }
 const newest=(a:DriverLoadHistoryItem,b:DriverLoadHistoryItem)=>new Date(b.scheduled_load_at||b.created_at).getTime()-new Date(a.scheduled_load_at||a.created_at).getTime();
 Object.values(result).forEach(group=>group.sort(newest));return result;
}
