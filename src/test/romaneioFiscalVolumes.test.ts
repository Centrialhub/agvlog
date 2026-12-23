import {expect,it} from 'vitest';
import {parseNFeXml} from '@/lib/documentParsers';
import {buildLoadRomaneioDocuments} from '@/lib/loads/loadRomaneioDocuments';
import {renderRomaneioRoutes} from '@/lib/romaneioPrint';
it('preserves multiple XML transport volumes once per invoice, independently of product lines and pallet estimate',()=>{
 const xml='<NFe><infNFe><ide><nNF>123</nNF></ide><dest><xNome>Cliente QA</xNome><enderDest><xBairro>ESPLANADA</xBairro><xMun>ESPLANADA - Janauba - MG</xMun><UF>MG</UF></enderDest></dest><transp><vol><qVol>20</qVol></vol><vol><qVol>27</qVol></vol></transp></infNFe></NFe>';
 const source=parseNFeXml(xml);expect(source.totalVolume).toBe(47);
 const fiscal={invoice_number:source.invoiceNumber,recipient:source.recipientName,recipient_city:source.recipientCity,recipient_neighborhood:source.recipientNeighborhood,recipient_state:source.recipientState,volume_count:source.totalVolume,
  remitter:'Fornecedor QA',value:100,weight_kg:20,issue_date:'2026-12-14'};
 const docs=buildLoadRomaneioDocuments([1,2].map(n=>({id:'item'+n,load_id:'load',fiscal_document_id:'nf',weight_kg:10,pallet_count:1,fiscal_documents:fiscal})));
 const html=renderRomaneioRoutes([{routeName:'JANAÚBA',loadNumber:'20261002',docs}]);
 expect(docs).toHaveLength(1);expect(docs[0]).toMatchObject({volumes:47,city:'Janauba',bairro:'ESPLANADA'});
 const printed=new DOMParser().parseFromString(html,'text/html');
 expect(printed.querySelector('.grand-totals td:last-child')?.textContent).toBe('47');
 expect(html).toContain('Nº da carga: 20261002');
});
