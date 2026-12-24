import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Traceability from '@/pages/Traceability';
const m=vi.hoisted(()=>({ranges:[] as number[][],counts:[] as unknown[],proofIds:[] as string[][],deleted:false}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'10000000-0000-4000-8000-000000000001'}})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:vi.fn()})}));
vi.mock('@/hooks/useOperationalEvents',()=>({useCreateOperationalEvent:()=>({isPending:false,mutateAsync:vi.fn()})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
 let offset=0;const q={select:(_columns:string,options?:unknown)=>{if(table==='fiscal_documents')m.counts.push(options);return q;},eq:()=>q,order:()=>q,gte:()=>q,lte:()=>q,lt:()=>q,ilike:()=>q,limit:()=>q,
  in:(_key:string,ids:string[])=>{if(table==='proof_of_delivery')m.proofIds.push(ids);return q;},range:(from:number,to:number)=>{if(table==='fiscal_documents')m.ranges.push([from,to]);offset=from;return q;},
  abortSignal:async()=>({error:null,data:table==='fiscal_documents'?Array.from({length:offset===0?51:1},(_,i)=>({id:'note-'+(offset+i),invoice_number:String(900000+offset+i),created_at:'2026-12-18T12:00:00Z',document_type:'inbound',status:m.deleted&&i===0?'deleted':'confirmed',deleted_at:m.deleted&&i===0?'2026-12-15T12:00:00Z':null,recipient:'Cliente QA',load_id:null})):[]})};return q;
}}}));
afterEach(()=>{cleanup();m.ranges=[];m.counts=[];m.proofIds=[];m.deleted=false;});
it('labels excluded notes explicitly and leaves them out of the pending count without hiding their history',async()=>{
 m.deleted=true;const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 render(<MemoryRouter><QueryClientProvider client={client}><Traceability/></QueryClientProvider></MemoryRouter>);
 const invoice=await screen.findByText('900000');const row=invoice.closest('tr')!;
 expect(within(row).getByText('Excluída')).toBeInTheDocument();
 expect(screen.getByText('Pendente',{selector:'p'}).parentElement).toHaveTextContent('49');
 expect(screen.getByText('Página 1 · 50 documento(s) nesta página')).toBeInTheDocument();
 client.clear();
});
it('loads fifty notes without an exact count, uses the extra row only for Next, and ends on the last page',async()=>{
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 render(<MemoryRouter><QueryClientProvider client={client}><Traceability/></QueryClientProvider></MemoryRouter>);
 await screen.findByText('900000');expect(screen.queryByText('900050')).not.toBeInTheDocument();
 expect(screen.getByText('Página 1 · 50 documento(s) nesta página')).toBeInTheDocument();
 expect(m.ranges).toEqual([[0,50]]);expect(m.counts).toEqual([undefined]);expect(m.proofIds[0]).toHaveLength(50);expect(m.proofIds[0]).not.toContain('note-50');
 fireEvent.click(screen.getByRole('button',{name:'Próxima'}));await screen.findByText('900050');
 await waitFor(()=>expect(screen.getByRole('button',{name:'Próxima'})).toBeDisabled());
 expect(screen.getByText('Página 2 · 1 documento(s) nesta página')).toBeInTheDocument();expect(m.ranges).toEqual([[0,50],[50,100]]);
 expect(m.counts).toEqual([undefined,undefined]);expect(screen.getByRole('button',{name:'Anterior'})).toBeEnabled();client.clear();
});
