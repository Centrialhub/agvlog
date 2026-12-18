import {z} from 'zod';
const uuid=z.string().uuid();
export interface PhotoDraft {version:1;requestId:string;tenantId:string;actorId:string;loadId:string;documentId:string;invoice:string;blob:Blob;name:string;type:string;path:string|null;createdAt:string}
const dbName='agvlog-driver-photo-supplements-v1';
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{
 const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>{const store=r.result.createObjectStore('drafts',{keyPath:'requestId'});store.createIndex('scope',['tenantId','actorId']);};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Feche outra aba de atualização e tente novamente.'));
});}
async function transaction<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>){
 const db=await database();return new Promise<T>((resolve,reject)=>{const tx=db.transaction('drafts',mode);const request=work(tx.objectStore('drafts'));
 tx.oncomplete=()=>{db.close();resolve(request.result);};tx.onerror=()=>{db.close();reject(tx.error||request.error);};tx.onabort=()=>{db.close();reject(tx.error||new Error('Não foi possível preservar a foto neste aparelho.'));};
 });
}
export const photoDraftStore={
 async exists(){if(typeof indexedDB==='undefined')return false;if(typeof indexedDB.databases!=='function')return true;return (await indexedDB.databases()).some(db=>db.name===dbName);},
 async list(tenant:string,actor:string){const rows=await transaction<PhotoDraft[]>('readonly',s=>s.index('scope').getAll(IDBKeyRange.only([tenant,actor])));
  return rows.filter(r=>r.tenantId===tenant&&r.actorId===actor).map(r=>{if(r.version!==1||!uuid.safeParse(r.requestId).success||!uuid.safeParse(r.loadId).success||!uuid.safeParse(r.documentId).success||!r.blob||typeof r.blob.size!=='number')throw new Error('Há uma foto local que precisa de conferência; ela foi preservada.');return r;});},
 async put(row:PhotoDraft){await transaction('readwrite',s=>s.put(row));},
 async remove(id:string){await transaction('readwrite',s=>s.delete(id));},
};
