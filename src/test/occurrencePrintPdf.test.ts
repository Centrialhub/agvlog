// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {mkdirSync,writeFileSync} from 'node:fs';
import {buildOccurrencePrintPdf} from '@/lib/operationalEvents/occurrencePrintPdf';
import {occurrencePrintProducts} from '@/lib/operationalEvents/occurrencePrintData';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';
const tenant='20000000-0000-4000-8000-000000000001';
function eventWithRows(count=3):OperationalEvent{
 const rows=Array.from({length:count},(_,n)=>({item_id:`item-${n}`,document_id:'20000000-0000-4000-8000-000000000002',invoice_number:'123456',description:['Sabonete líquido 250 ml','Shampoo 325 ml','Condicionador 300 ml'][n%3]+` - lote de conferência ${n+1}`,code:`PRD${n+1}`,unit:'UN',quantity_original:12,quantity_returned:n%3+1}));
 return {id:'20000000-0000-4000-8000-000000000003',tenant_id:tenant,event_type:'missing_goods',severity:'medium',created_at:'2026-12-11T19:00:00Z',resolved_at:null,description:'Cliente informou falta de mercadoria no recebimento. Separar os itens indicados para conferência no galpão e retorno à operação.',resolution:null,loads:{load_number:'20261000'},vehicles:{plate:'ABC1D23'},drivers:{name:'Motorista de demonstração'},clients:{company_name:'Mercado de demonstração'},fiscal_documents:{invoice_number:'123456'},report_details:{stop_name:'Montes Claros / MG',returned_product_rows:rows,returned_items:Object.fromEntries(rows.map(r=>[r.item_id,r.quantity_returned]))}} as unknown as OperationalEvent;
}
it('prints only item-level quantities that match the saved occurrence, without inventing prices or approval',()=>{
 const e=eventWithRows();expect(occurrencePrintProducts(e)).toHaveLength(3);
 e.report_details={returned_items:{a:2},returned_product_rows:[{item_id:'a',description:'Sabonete',unit:'UN',quantity_returned:99},{item_id:'b',description:'Shampoo',unit:'UN',quantity_returned:1}]};
 expect(occurrencePrintProducts(e)).toEqual([]);
 const pdf=buildOccurrencePrintPdf({event:eventWithRows(),company:'AGV | DISTRIBUIÇÃO E LOGÍSTICA',timeZone:'America/Sao_Paulo'});
 expect(pdf.getNumberOfPages()).toBe(1);expect(pdf.output()).toContain('PRD3');expect(pdf.output()).not.toContain('R$ 0,00');
});
it('keeps long reports and all product rows across pages, with a separate checking block and total pages',()=>{
 const e=eventWithRows(90);e.description=Array.from({length:100},(_,n)=>`Relato detalhado ${n+1}: preservar todas as observações para a conferência.`).join('\n');
 const pdf=buildOccurrencePrintPdf({event:e,company:'AGV',timeZone:'America/Sao_Paulo'});
 expect(pdf.getNumberOfPages()).toBeGreaterThan(3);expect(pdf.output()).toContain('PRD90');expect(pdf.output()).toContain('Relato detalhado 100');
});
it('renders an identified A4 preview using stored invoice data and preserves blank conference fields',()=>{
 const e=eventWithRows();const invoices=[{id:'20000000-0000-4000-8000-000000000002',tenant_id:tenant,invoice_number:'123456',remitter:'Fornecedor de demonstração Ltda.',recipient:'Mercado de demonstração',issue_date:'2026-12-09'}];
 const pdf=buildOccurrencePrintPdf({event:e,company:'AGV | DISTRIBUIÇÃO E LOGÍSTICA',timeZone:'America/Sao_Paulo',invoices,printedAt:new Date('2026-12-11T19:00:00Z')});
 expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210,0);expect(pdf.output()).toContain('09/12/2026');expect(pdf.output()).toContain('Conferente:');
 if(process.env.AGV_PRINT_PREVIEW_DIR){mkdirSync(process.env.AGV_PRINT_PREVIEW_DIR,{recursive:true});writeFileSync(process.env.AGV_PRINT_PREVIEW_DIR+'/ocorrencia-modelo.pdf',Buffer.from(pdf.output('arraybuffer')));
  writeFileSync(process.env.AGV_PRINT_PREVIEW_DIR+'/ocorrencia-longa.pdf',Buffer.from(buildOccurrencePrintPdf({event:eventWithRows(90),company:'AGV',timeZone:'America/Sao_Paulo'}).output('arraybuffer')));}
});

