import {expect,it} from 'vitest';
import {buildLoadRomaneioDocuments,type RomaneioLoadItem} from '@/lib/loads/loadRomaneioDocuments';
import {buildRomaneioCityBlocks,renderRomaneioRoutes} from '@/lib/romaneioPrint';
const invoice={invoice_number:'635097',remitter:'Fornecedor QA',recipient:'Cliente QA',recipient_city:'BRASILIA DE MINAS',recipient_state:'MG',recipient_neighborhood:'Centro',value:2614.56,weight_kg:132.809,issue_date:'2026-11-26',volume_count:1};
const item=(id:string,docId:string|null,weight:number|null,pallets=0):RomaneioLoadItem=>({id,load_id:'load',fiscal_document_id:docId,weight_kg:weight,pallet_count:pallets,fiscal_documents:{...invoice}});
it('prints one invoice instead of 28 products and counts its value once while preserving physical totals',()=>{
 const products=Array.from({length:28},(_,index)=>item('product-'+index,'invoice',index===0?105.809:1,index===0?1:0));
 const original=structuredClone(products),docs=buildLoadRomaneioDocuments(products),totals=buildRomaneioCityBlocks(docs);
 expect(docs).toHaveLength(1);expect(totals.totalNotas).toBe(1);expect(totals.totalValor).toBe(2614.56);
 expect(totals.totalPeso).toBeCloseTo(132.809,6);expect(totals.totalVolumes).toBe(1);
 const html=renderRomaneioRoutes([{routeName:'QA',docs}]);expect(html.match(/<td class="center">635097<\/td>/g)).toHaveLength(1);
 expect(products).toEqual(original);
});
it('does not collapse invoices sharing a number, different loads or unlinked manual items',()=>{
 const docs=buildLoadRomaneioDocuments([item('a','invoice-a',1),item('b','invoice-b',2),{...item('c','invoice-a',3),load_id:'other-load'},item('d',null,4),item('e',null,5)]);
 expect(docs).toHaveLength(5);expect(new Set(docs.map(doc=>doc.id)).size).toBe(5);
});
it('preserves zero product weights and uses the invoice fallback only once when all allocations are missing',()=>{
 expect(buildLoadRomaneioDocuments([item('a','invoice',0),item('b','invoice',0)])[0].peso).toBe(0);
 expect(buildLoadRomaneioDocuments([item('a','invoice',null),item('b','invoice',null)])[0].peso).toBe(132.809);
});
it('reproduces the city report with 186 product lines as 11 invoices, not 186 notes',()=>{
 const products=Array.from({length:186},(_,index)=>({...item('p'+index,'nf'+index%11,1,index<11?1:0),fiscal_documents:{...invoice,invoice_number:'NF'+index%11,value:100}}));
 const totals=buildRomaneioCityBlocks(buildLoadRomaneioDocuments(products));
 expect(totals).toMatchObject({totalNotas:11,totalValor:1100,totalPeso:186,totalVolumes:11});
});
it('prints fiscal package count once per NF, never pallets or product quantity',()=>{
 const rows=[item('a','invoice',10,1),item('b','invoice',20,1)].map(row=>({...row,fiscal_documents:{...invoice,volume_count:67}}));
 const docs=buildLoadRomaneioDocuments(rows);expect(docs).toHaveLength(1);expect(docs[0].volumes).toBe(67);
 expect(buildRomaneioCityBlocks(docs)).toMatchObject({totalVolumes:67,missingVolumeNotes:0});
});
it('flags missing fiscal volumes instead of inventing one package from one pallet',()=>{
 const docs=buildLoadRomaneioDocuments([{...item('a','invoice',10,1),fiscal_documents:{...invoice,volume_count:null}}]);
 expect(docs[0].volumes).toBeNull();const totals=buildRomaneioCityBlocks(docs);expect(totals).toMatchObject({totalVolumes:0,missingVolumeNotes:1});
 expect(totals.html).toContain('Não inf.');expect(renderRomaneioRoutes([{routeName:'QA',docs}])).toContain('1 nota(s)/item(ns) sem quantidade de volumes informada');
});
it('keeps Esplanada as neighbourhood while grouping its Janauba note with the other Janaúba deliveries',()=>{
 const rows=[{...item('a','nf-a',10),fiscal_documents:{...invoice,recipient_city:'ESPLANADA - Janauba - MG',recipient_neighborhood:'ESPLANADA'}},
 {...item('b','nf-b',20),fiscal_documents:{...invoice,recipient_city:'JANAÚBA',recipient_neighborhood:'CENTRO'}}];
 const original=structuredClone(rows);const docs=buildLoadRomaneioDocuments(rows);expect(docs[0]).toMatchObject({city:'Janauba',bairro:'ESPLANADA'});
 const blocks=buildRomaneioCityBlocks(docs);expect(blocks.html.match(/class="city-section"/g)).toHaveLength(1);expect(blocks.html).not.toContain('Cidade: ESPLANADA');expect(rows).toEqual(original);
});
