// @vitest-environment node
import {randomUUID} from 'node:crypto';
import {expect,it} from 'vitest';
import {createRedeliveryDatabase,redeliveryPayload,requestRedelivery} from './helpers/redeliveryDatabase';
import {seedUndelivered} from './helpers/deliveryAttemptDatabase';
import {operationIds as i} from './helpers/operationOutcomeDatabase';
import {changeDocuments,documentChangePayload} from './helpers/documentChangesDatabase';
import {createDocumentChangeOutbox,pendingDocumentChanges} from '@/lib/loads/documentChangesOutbox';
it('recovers the native multi-product redelivery ACK with the original request and no duplicate allocation',async()=>{
 const {db,stop}=await createRedeliveryDatabase();try{
  await db.exec('begin');
  // Synthetic owner fixture: two physical products of the same NF before its outcome snapshot.
  await db.query(`insert into load_items(id,tenant_id,load_id,fiscal_document_id,item_description,quantity,pallet_count,weight_kg,volume_m3,status)
   values($1,$2,$3,$4,'Segundo produto QA',2,0,3,0,'loaded')`,[randomUUID(),i.tenant,i.load,i.doc]);
  await seedUndelivered(db,stop);await requestRedelivery(db,await redeliveryPayload(db));
  const p=await documentChangePayload(db,'attach',i.load2,[i.doc]);const rows=new Map<string,string>();
  const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>{rows.set(k,v);},removeItem:(k:string)=>{rows.delete(k);},key:(n:number)=>[...rows.keys()][n]??null,get length(){return rows.size;}} as Storage;
  let loseReply=true;const sent:unknown[]=[];let ack:Record<string,unknown>|undefined;
  const outbox=createDocumentChangeOutbox({storage,uuid:randomUUID,changed:()=>{},assertContext:()=>{},lock:async(_key,work)=>work(),send:async payload=>{
   sent.push(payload);ack=await changeDocuments(db,payload);if(loseReply){loseReply=false;return {data:{},error:null};}return {data:ack,error:null};
  }});
  await expect(outbox.submit(i.tenant,i.operator,p)).rejects.toThrow('não confirmou');
  expect(ack).toMatchObject({document_count:1,updated:1,added:2});expect(pendingDocumentChanges(storage,i.tenant,i.operator)).toHaveLength(1);
  expect(await outbox.recover(i.tenant,i.operator,i.load2)).toMatchObject({document_count:1,added:2});expect(sent[1]).toEqual(sent[0]);expect(storage.length).toBe(0);
  expect((await db.query('select count(*)::int n from current_load_items where load_id=$1 and fiscal_document_id=$2',[i.load2,i.doc])).rows[0]).toEqual({n:2});
  expect((await db.query('select count(*)::int n from load_items where load_id=$1 and fiscal_document_id=$2',[i.load,i.doc])).rows[0]).toEqual({n:2});
 }finally{await db.close();}
},30000);
