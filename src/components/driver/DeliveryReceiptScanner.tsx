import {useEffect,useRef,useState} from 'react';
import {Camera,FileCheck2,ImageIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {processReceiptScan,type ReceiptScanResult} from '@/lib/driver/receiptScan';
import type {ReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
import {validateUploadFile} from '@/lib/uploadPolicy';

interface Props{
 value:ReceiptScanResult|null;
 qualityPolicy:ReceiptScanQualityPolicy;
 onChange:(value:ReceiptScanResult|null)=>void;
 onError:(message:string)=>void;
}
export default function DeliveryReceiptScanner({value,qualityPolicy,onChange,onError}:Props){
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),active=useRef(false),mounted=useRef(true);
 const [busy,setBusy]=useState(false),[preview,setPreview]=useState<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(!value){setPreview(null);return;}
  const url=URL.createObjectURL(value.processed);setPreview(url);return()=>URL.revokeObjectURL(url);
 },[value]);
 async function select(event:React.ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file||active.current)return;
  active.current=true;setBusy(true);
  try{
   validateUploadFile(file,'image');onChange(null);
   // Give the camera time to close and paint progress before processing pixels.
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   const result=await processReceiptScan(file,{qualityPolicy,preserveFullFrame:true});
   if(mounted.current)onChange(result);
  }catch(error){if(mounted.current)onError(error instanceof Error?error.message:'Não foi possível preparar a foto. Tente novamente.');}
  finally{active.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="space-y-3 rounded-md border p-3" aria-labelledby="receipt-scan-title" aria-busy={busy}>
  <p id="receipt-scan-title" className="text-sm font-semibold">Foto do canhoto (opcional)</p>
  <p className="text-xs text-muted-foreground">Fotografe o papel inteiro, com boa luz. A digitalização é automática.</p>
  {preview?<img src={preview} alt="Prévia do canhoto digitalizado" className="max-h-64 w-full rounded border object-contain"/>:null}
  {value?.quality.accepted?<p role="status" className="flex items-center gap-2 text-xs text-primary"><FileCheck2 className="h-4 w-4"/>Foto preparada. Confira a prévia e confirme a entrega.</p>:null}
  {value&&!value.quality.accepted?<p role="alert" className="text-sm text-destructive">{value.quality.rejectionReasons[0]||'A foto não ficou legível. Fotografe novamente com boa luz.'}</p>:null}
  {value?.quality.accepted&&value.quality.requiresConfirmation?<p className="text-xs text-muted-foreground">{value.quality.warnings[0]} Ao confirmar o envio, você confirma que consegue ler o canhoto da prévia.</p>:null}
  <Button type="button" className="w-full min-h-12" disabled={busy} onClick={()=>camera.current?.click()}><Camera className="mr-2 h-5 w-5"/>{busy?'Digitalizando…':value?'Tirar outra foto':'Tirar foto do canhoto'}</Button>
  <Button type="button" variant="ghost" className="w-full text-xs" disabled={busy} onClick={()=>gallery.current?.click()}><ImageIcon className="mr-2 h-4 w-4"/>Usar foto já tirada</Button>
  {value && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={()=>onChange(null)}>Remover foto e continuar sem canhoto</Button>}
  {busy?<p role="status" className="text-xs text-muted-foreground">Preparando a foto…</p>:null}
  <input ref={camera} aria-label="Fotografar canhoto pela câmera nativa" type="file" accept="image/*" capture="environment" className="hidden" onChange={select}/>
  <input ref={gallery} aria-label="Selecionar foto do canhoto" type="file" accept="image/*" className="hidden" onChange={select}/>
 </section>;
}
