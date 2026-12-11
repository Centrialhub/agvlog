import {expect,it} from 'vitest';
import {clientOccurrenceText} from '@/lib/operationalEvents/clientOccurrenceText';
const event={event_type:'missing_goods' as const,report_details:null,created_at:'2026-12-04T19:42:00Z',clients:{company_name:'Mercado QA'},loads:{load_number:'999001'},drivers:{name:'Motorista QA'},description:'FALTA DE MERCADORIA\nNota: 123\nItem: Produto QA - QTD 2',resolved_at:null,resolution:null};
it('preserves the driver report even when structured report_details are absent',()=>{
 const text=clientOccurrenceText(event,'Falta de mercadoria');
 expect(text).toContain(event.description);expect(text).toContain('Mercado QA');expect(text).toContain('Carga: 999001');expect(text).toContain('em análise pela operação');
 expect(text).not.toContain('Mercadoria pertencente a palete');
});
it('keeps selected returned products, quantities and invoice numbers separate',()=>{
 const text=clientOccurrenceText({...event,report_details:{returned_product_rows:[{description:'Produto A',quantity_returned:2,unit:'UN',invoice_number:'123'},{description:'Produto B',quantity_returned:1,unit:'CX',invoice_number:'124'}]}});
 expect(text).toContain('• Produto A — quantidade informada: 2 UN · NF 123');expect(text).toContain('• Produto B — quantidade informada: 1 CX · NF 124');
});
it('distinguishes a requested discount from a recorded operational resolution',()=>{
 const text=clientOccurrenceText({...event,description:'Cliente solicita desconto de 5%'});
 expect(text).toContain('solicita desconto');expect(text).toContain('em análise');expect(text).not.toContain('aprovado');
 expect(clientOccurrenceText({...event,resolved_at:'2026-12-05T12:00:00Z',resolution:'Cliente orientado sobre a reposição'})).toContain('Retorno da operação: Cliente orientado sobre a reposição');
});
it('uses the historical catalog name and the canonical invoice in the copied report',()=>{
 const text=clientOccurrenceText({...event,report_details:{label:'Solicitar reentrega'},fiscal_documents:{invoice_number:'636421'}},'Outro');
 expect(text).toContain('Ocorrência: Solicitar reentrega');expect(text).toContain('NF: 636421');
});
