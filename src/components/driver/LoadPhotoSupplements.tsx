import {formatLoadNumber} from '@/lib/loads/loadNumberLabel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { getErrorMessage } from '@/lib/errors';
import { validateUploadContent } from '@/lib/uploadPolicy';
import { getPhotoContext,photoDraftStore,registerPhotoDraft,sendPhotoDraft,uploadPhotoDraft,type PhotoDraft } from '@/lib/driver/loadPhotoSupplements';

export function LoadPhotoSupplements(props:{loadId?:string;readOnly?:boolean}){
 const {user}=useAuth();const {currentTenant}=useTenant();
 if(!user?.id||!currentTenant?.id)return null;
 return <PhotoSupplementScope key={[currentTenant.id,user.id,props.loadId??'all',!!props.readOnly].join(':')} {...props} tenant={currentTenant.id} actor={user.id}/>;
}
function PhotoSupplementScope({loadId,readOnly=false,tenant,actor}:{loadId?:string;readOnly?:boolean;tenant:string;actor:string}){
 const latest=useRef({tenant,actor});latest.current={tenant,actor};const alive=useRef(true),busy=useRef(false);
 const [pending,setPending]=useState<PhotoDraft[]>([]),[working,setWorking]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[search,setSearch]=useState('');
 const query=useQuery({queryKey:['driver_load_photo_supplements',tenant,actor,loadId??'all'],enabled:!!tenant&&!!actor,retry:false,refetchInterval:30000,
  queryFn:()=>getPhotoContext(tenant!,actor!,loadId)});
 const assertContext=useCallback(()=>{if(!alive.current||latest.current.actor!==actor||latest.current.tenant!==tenant)throw new Error('A sessão mudou. A foto continua preservada na sessão original.');},[tenant,actor]);
 const refresh=useCallback(async()=>{if(!tenant||!actor||readOnly)return;const rows=await photoDraftStore.list(tenant,actor);assertContext();setPending(rows.filter(r=>!loadId||r.loadId===loadId));},[tenant,actor,readOnly,loadId,assertContext]);
 const flush=useCallback(async()=>{
  if(!tenant||!actor||readOnly||busy.current||!navigator.onLine)return;
  busy.current=true;setWorking(true);setError('');
  try{if(!navigator.locks)throw new Error('Use o Chrome atualizado para enviar a foto.');await navigator.locks.request('agvlog:load-photos:'+tenant+':'+actor,async()=>{
   const rows=await photoDraftStore.list(tenant,actor);const failures:string[]=[];for(const row of rows.filter(r=>!loadId||r.loadId===loadId)){
    assertContext();try{await sendPhotoDraft(row,{assertContext,put:photoDraftStore.put,remove:photoDraftStore.remove,upload:uploadPhotoDraft,register:registerPhotoDraft});
    assertContext();setMessage('Foto anexada à NF '+row.invoice+'. Baixas preservadas.');
    }catch(cause){assertContext();failures.push('NF '+row.invoice+': '+getErrorMessage(cause,'Foto preservada para reenvio.'));}
   }
   if(failures.length)setError(failures.slice(0,3).join(' '));
  });await query.refetch();}catch(cause){if(alive.current&&latest.current.actor===actor&&latest.current.tenant===tenant)setError(getErrorMessage(cause,'Foto preservada neste aparelho. Tente enviar novamente.'));}
  finally{busy.current=false;if(alive.current&&latest.current.actor===actor&&latest.current.tenant===tenant){setWorking(false);await refresh().catch(()=>setError('Não foi possível consultar as fotos locais. Nenhum registro foi apagado.'));}}
 },[tenant,actor,readOnly,loadId,assertContext,refresh,query.refetch]);
 const hasGrant=!!query.data?.loads.some(l=>l.can_upload);
 useEffect(()=>{alive.current=true;setPending([]);setMessage('');setError('');
  if(!readOnly)void (async()=>{if(hasGrant||await photoDraftStore.exists()){assertContext();await refresh();await flush();}})().catch(c=>{if(alive.current)setError(getErrorMessage(c));});
  const online=()=>void flush();window.addEventListener('online',online);return()=>{alive.current=false;window.removeEventListener('online',online);};
 },[refresh,flush,hasGrant,readOnly,assertContext]);
 const add=async(file:File,load:string,document:string,invoice:string)=>{
  if(!tenant||!actor||busy.current)return;
  try{assertContext();await validateUploadContent(file,'image');assertContext();const rows=await photoDraftStore.list(tenant,actor);
   if(rows.some(r=>r.loadId===load&&r.documentId===document))throw new Error('Esta nota já possui uma foto aguardando envio. Use Enviar fotos pendentes.');
   await photoDraftStore.put({version:1,requestId:crypto.randomUUID(),tenantId:tenant,actorId:actor,loadId:load,documentId:document,invoice,blob:file,name:file.name,type:file.type,path:null,createdAt:new Date().toISOString()});
   assertContext();setMessage('Foto salva neste aparelho.');await refresh();await flush();
  }catch(cause){if(alive.current&&latest.current.actor===actor&&latest.current.tenant===tenant)setError(getErrorMessage(cause,'Não foi possível salvar a foto.'));}
 };
 const open=async(path:string)=>{const win=window.open('','_blank');if(!win){setError('Permita abrir a foto em outra aba.');return;}win.opener=null;
  try{assertContext();const {data,error:failure}=await supabase.storage.from('receipts').createSignedUrl(path,60);if(failure||!data?.signedUrl)throw failure||new Error('Foto indisponível.');assertContext();win.location.href=data.signedUrl;}catch(cause){win.close();setError(getErrorMessage(cause));}};
 const loads=query.data?.loads.filter(l=>!readOnly||l.documents.some(d=>d.photos.length))??[];
 if(!loads.length&&!pending.length&&!error&&!query.isError)return null;
 return <section className="space-y-3 rounded-lg border border-primary/30 bg-background p-3" aria-label="Fotos complementares de cargas">
  <p className="font-semibold">Fotos complementares {readOnly?'recebidas':'liberadas'}</p><p className="text-sm text-muted-foreground">Anexar foto não altera a baixa da nota. Os registros anteriores permanecem preservados.</p>
  {query.isError&&<p role="alert">Não foi possível consultar o acesso às fotos. <Button size="sm" onClick={()=>void query.refetch()}>Atualizar acesso</Button></p>}
  {message&&<p role="status" className="text-sm">{message}</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {!!pending.length&&<div><p>{pending.length} foto(s) salva(s) neste aparelho aguardando confirmação.</p><Button disabled={working} onClick={()=>void flush()}>{working?'Enviando fotos…':'Enviar fotos pendentes'}</Button></div>}
  {loads.map(load=><details key={load.id} className="rounded border p-3"><summary className="cursor-pointer font-semibold">Carga {formatLoadNumber(load.load_number)} — {readOnly?'visualizar fotos':'abrir notas e anexar foto'}</summary>
   {!readOnly&&<Input className="my-3" aria-label="Buscar nota para foto complementar" placeholder="Número da NF ou cliente" value={search} onChange={e=>setSearch(e.target.value)}/>}
   <div className="space-y-3 pt-2">{load.documents.filter(d=>(!readOnly||d.photos.length)&&(!search||[d.invoice_number,d.recipient].join(' ').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))).map(doc=><article key={doc.id} className="space-y-2 border-t py-2">
    <p className="font-medium">NF {doc.invoice_number||'Sem número'} — {doc.recipient||'Cliente'}</p><p className="text-xs text-muted-foreground">{doc.photos.length} foto(s) complementar(es) confirmada(s)</p>
    <div className="flex flex-wrap gap-2">{doc.photos.map((photo,index)=><Button key={photo.id} variant="outline" size="sm" onClick={()=>void open(photo.path)}>Ver foto {index+1}</Button>)}</div>
    {!readOnly&&load.can_upload&&<label className="block text-sm font-medium">Tirar ou escolher foto da NF {doc.invoice_number}<input className="mt-1 block max-w-full text-sm" type="file" accept="image/*" capture="environment" disabled={working||pending.some(r=>r.documentId===doc.id)} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void add(f,load.id,doc.id,doc.invoice_number||doc.id);}}/></label>}
   </article>)}</div>
  </details>)}
 </section>;
}
