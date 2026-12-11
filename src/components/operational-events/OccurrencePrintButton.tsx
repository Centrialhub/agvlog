import {useRef,useState} from 'react';
import {Printer} from 'lucide-react';
import {z} from 'zod';
import {Button} from '@/components/ui/button';
import {useTenant} from '@/hooks/useTenant';import {useAuth} from '@/hooks/useAuth';
import {supabase} from '@/integrations/supabase/client';
import {useToast} from '@/hooks/use-toast';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';
import {occurrencePrintProducts,type PrintInvoice} from '@/lib/operationalEvents/occurrencePrintData';
const invoiceSchema=z.object({id:z.string().uuid(),tenant_id:z.string().uuid(),invoice_number:z.string().nullable(),remitter:z.string().nullable(),recipient:z.string().nullable(),issue_date:z.string().nullable()});
export function OccurrencePrintButton({event,timeZone}:{event:OperationalEvent;timeZone:string}){
 const {currentTenant,currentRole}=useTenant();const {user}=useAuth();const {toast}=useToast();
 const [busy,setBusy]=useState(false),working=useRef(false);const scope=`${currentTenant?.id}:${user?.id}:${currentRole}:${event.id}`;const latest=useRef(scope);latest.current=scope;
 const allowed=!!user&&!!currentTenant&&event.tenant_id===currentTenant.id&&['owner','admin','operator'].includes(currentRole??'');
 const print=async()=>{
  if(!allowed||working.current)return;
  // Open synchronously on the user's click, before lazy PDF loading / network reads.
  const popup=window.open('','_blank');if(!popup){toast({title:'Permita abrir a prévia',description:'O navegador bloqueou a nova janela de impressão.',variant:'destructive'});return;}
  popup.opener=null;popup.document.title='Preparando impressão da ocorrência';popup.document.body.textContent='Preparando a ocorrência para impressão…';
  const expected=scope;working.current=true;setBusy(true);const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const ids=[...new Set([event.fiscal_document_id,...occurrencePrintProducts(event).map(p=>p.documentId)].filter((id):id is string=>!!id))];
   if(ids.length>200||ids.some(id=>!z.string().uuid().safeParse(id).success))throw new Error('Vínculos de notas inconsistentes. Revise a ocorrência antes de imprimir.');
   let invoices:PrintInvoice[]=[];
   if(ids.length){const {data,error}=await supabase.from('fiscal_documents').select('id,tenant_id,invoice_number,remitter,recipient,issue_date').eq('tenant_id',currentTenant.id).in('id',ids).limit(200).abortSignal(controller.signal);
    if(error)throw error;invoices=z.array(invoiceSchema).parse(data);if(invoices.some(i=>i.tenant_id!==currentTenant.id||!ids.includes(i.id)))throw new Error('Dados incompatíveis com a empresa selecionada.');
   }
   const {buildOccurrencePrintPdf}=await import('@/lib/operationalEvents/occurrencePrintPdf');
   if(latest.current!==expected)throw new Error('A sessão, empresa ou ocorrência mudou. Abra novamente a ocorrência para imprimir.');
   if(popup.closed)throw new Error('A prévia foi fechada. Clique em Imprimir ocorrência novamente.');
   const pdf=buildOccurrencePrintPdf({event,company:currentTenant.name,timeZone,invoices});pdf.autoPrint();
   const url=URL.createObjectURL(pdf.output('blob'));popup.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),300000);
   toast({title:'Ocorrência pronta para impressão',description:'Use a impressora da prévia ou Salvar como PDF para enviar ao galpão.'});
  }catch(error){const message=error instanceof Error?error.message:'Não foi possível preparar a ocorrência. Tente novamente.';
   if(!popup.closed)popup.document.body.textContent=`Não foi possível preparar a impressão. ${message}`;
   if(latest.current===expected)toast({title:'Falha na impressão',description:message,variant:'destructive'});
  }finally{clearTimeout(timer);working.current=false;setBusy(false);}
 };
 return <Button size="sm" variant="outline" disabled={!allowed||busy} onClick={()=>void print()}><Printer className="mr-1 h-4 w-4"/>{busy?'Preparando impressão…':'Imprimir ocorrência'}</Button>;
}
