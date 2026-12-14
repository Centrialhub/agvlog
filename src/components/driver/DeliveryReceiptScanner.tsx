import {useEffect,useId,useRef,useState} from 'react';
import {Camera,FileCheck2,ImageIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {processReceiptScan,type ReceiptScanResult} from '@/lib/driver/receiptScan';
import type {ReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
import {validateUploadFile} from '@/lib/uploadPolicy';

interface Props{
 required?:boolean;
 value:ReceiptScanResult|null;
 qualityPolicy:ReceiptScanQualityPolicy;
 onChange:(value:ReceiptScanResult|null)=>void;
 onError:(message:string)=>void;
}
export default function DeliveryReceiptScanner({value,qualityPolicy,onChange,onError,required=false}:Props){
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),active=useRef(false),mounted=useRef(true);
 const cameraId=useId(),galleryId=useId(),generation=useRef(0),cancelCurrent=useRef<(()=>void)|null>(null);
 const titleId=useId();
 const [issue,setIssue]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[preview,setPreview]=useState<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;cancelCurrent.current?.();};},[]);
 useEffect(()=>{
  if(!value){setPreview(null);return;}
  const url=URL.createObjectURL(value.processed);setPreview(url);return()=>URL.revokeObjectURL(url);
 },[value]);
 async function select(event:React.ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file||active.current)return;
  const current=++generation.current;const valid=()=>mounted.current&&generation.current===current;
  active.current=true;setBusy(true);setIssue(null);
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   validateUploadFile(file,'image');
   // Native camera return may leave animation frames suspended on Android.
   const prepare=new Promise<void>(resolve=>setTimeout(resolve,0)).then(()=>{if(!valid())throw new Error('Preparação cancelada.');return processReceiptScan(file,{qualityPolicy,preserveFullFrame:true});});
   const result=await Promise.race([prepare,
    new Promise<never>((_,reject)=>{
     cancelCurrent.current=()=>reject(new Error('Preparação cancelada.'));
     timer=setTimeout(()=>reject(new Error('O navegador demorou para preparar a foto. Tente novamente ou use a galeria.')),25000);
    })]);
   if(valid())onChange(result);
  }catch(error){if(valid()){const message=error instanceof Error?error.message:'Não foi possível preparar a foto. Tente novamente.';setIssue(message);onError(message);}}
  finally{clearTimeout(timer);if(valid()){cancelCurrent.current=null;active.current=false;setBusy(false);}}
 }
 function cancel(){generation.current++;cancelCurrent.current?.();cancelCurrent.current=null;active.current=false;setBusy(false);setIssue('Preparação cancelada. Tente outra foto ou use a galeria.');}
 function keyboard(event:React.KeyboardEvent,ref:React.RefObject<HTMLInputElement>){if(!busy&&(event.key==='Enter'||event.key===' ')){event.preventDefault();ref.current?.click();}}
 return <section className="space-y-3 rounded-md border p-3" aria-labelledby={titleId} aria-busy={busy}>
  <p id={titleId} className="text-sm font-semibold">Foto do canhoto {required?'(obrigatória)':'(opcional)'}</p>
  <p className="text-xs text-muted-foreground">Fotografe o papel inteiro, com boa luz. A digitalização é automática.</p>
  {preview?<img src={preview} alt="Prévia do canhoto digitalizado" className="max-h-64 w-full rounded border object-contain"/>:null}
  {value?.quality.accepted?<p role="status" className="flex items-center gap-2 text-xs text-primary"><FileCheck2 className="h-4 w-4"/>Foto preparada. Confira a prévia e confirme a entrega.</p>:null}
  {value&&!value.quality.accepted?<p role="alert" className="text-sm text-destructive">{value.quality.rejectionReasons[0]||'A foto não ficou legível. Fotografe novamente com boa luz.'}</p>:null}
  {value?.quality.accepted&&value.quality.requiresConfirmation?<p className="text-xs text-muted-foreground">{value.quality.warnings[0]} Ao confirmar o envio, você confirma que consegue ler o canhoto da prévia.</p>:null}
  <Button asChild className="w-full min-h-12"><label htmlFor={cameraId} role="button" tabIndex={busy?-1:0} aria-disabled={busy} onClick={event=>{if(busy)event.preventDefault();}} onKeyDown={event=>keyboard(event,camera)}><Camera className="mr-2 h-5 w-5"/>{busy?'Digitalizando…':value?'Tirar outra foto':'Tirar foto do canhoto'}</label></Button>
  <Button asChild variant="ghost" className="w-full text-xs"><label htmlFor={galleryId} role="button" tabIndex={busy?-1:0} aria-disabled={busy} onClick={event=>{if(busy)event.preventDefault();}} onKeyDown={event=>keyboard(event,gallery)}><ImageIcon className="mr-2 h-4 w-4"/>Usar foto já tirada</label></Button>
  {busy?<Button type="button" variant="outline" className="w-full" onClick={cancel}>Cancelar preparação da foto</Button>:null}
  {issue?<p role="alert" className="text-sm text-destructive">{issue}</p>:null}
  <p className="text-xs text-muted-foreground">Se a câmera não abrir, fotografe pelo celular e escolha “Usar foto já tirada”. Prefira abrir o app no Chrome.</p>
  {value && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={()=>onChange(null)}>Remover foto e continuar sem canhoto</Button>}
  {busy?<p role="status" className="text-xs text-muted-foreground">Preparando a foto…</p>:null}
  <input id={cameraId} disabled={busy} ref={camera} aria-label="Fotografar canhoto pela câmera nativa" type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={select}/>
  <input id={galleryId} disabled={busy} ref={gallery} aria-label="Selecionar foto do canhoto" type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={select}/>
 </section>;
}
