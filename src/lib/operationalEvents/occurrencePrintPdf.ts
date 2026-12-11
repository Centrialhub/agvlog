import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';
import {eventDisplayLabel} from './eventDisplayLabel';
import {occurrencePrintProducts,type PrintInvoice} from './occurrencePrintData';
import {getAutoTableFinalY} from '@/lib/pdf/autoTable';
export interface OccurrencePrintOptions {event:OperationalEvent;company:string;timeZone:string;invoices?:PrintInvoice[];printedAt?:Date}
const navy:[number,number,number]=[19,49,83],muted:[number,number,number]=[91,107,126];
const clean=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim():'Não informado';
export function buildOccurrencePrintPdf({event,company,timeZone,invoices=[],printedAt=new Date()}:OccurrencePrintOptions){
 const doc=new jsPDF({format:'a4',unit:'mm'});const products=occurrencePrintProducts(event);const ref=event.id;
 const date=(value:string|null|undefined)=>{if(!value||!Number.isFinite(Date.parse(value)))return 'Não informado';return new Date(value).toLocaleString('pt-BR',{timeZone,dateStyle:'short',timeStyle:'short'});};
 const dateOnly=(value:string|null)=>{if(!value)return 'Não informado';const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(value);return match?`${match[3]}/${match[2]}/${match[1]}`:'Não informado';};
 const detail=(key:string)=>{const d=event.report_details;return d&&typeof d==='object'&&!Array.isArray(d)?d[key]:null;};
 const fmt=(value:number|null)=>value===null?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:6});
 let y=38;
 const header=()=>{
  doc.setFillColor(...navy);doc.rect(0,0,210,27,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(13);
  doc.text(doc.splitTextToSize(clean(company),178).slice(0,2),14,10);
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('OCORRÊNCIA | CONFERÊNCIA DO GALPÃO',14,23);
  doc.setTextColor(...muted);doc.setFontSize(7);doc.text(`Referência: ${ref}`,14,33);
 };
 const table=(head:string[][],body:(string|number)[][],widths?:Record<number,{cellWidth:number}>)=>{
  autoTable(doc,{startY:y,head,body,theme:'grid',margin:{left:14,right:14,top:38,bottom:18},
   styles:{font:'helvetica',fontSize:8,cellPadding:2.5,textColor:[26,37,49],lineColor:[222,228,235],lineWidth:0.15,overflow:'linebreak'},
   headStyles:{fillColor:navy,textColor:[255,255,255],fontStyle:'bold',fontSize:8},
   alternateRowStyles:{fillColor:[247,249,252]},columnStyles:widths,rowPageBreak:'avoid',showHead:'everyPage'});
  y=getAutoTableFinalY(doc,y)+6;
 };
 table([['REGISTRO DA OCORRÊNCIA','SITUAÇÃO']],[[eventDisplayLabel(event),event.resolved_at?'Encerrada pela operação':'Aberta / em análise']],[{cellWidth:126},{cellWidth:56}]);
 table([['DADOS DA OPERAÇÃO','IDENTIFICAÇÃO']],[[`Abertura: ${date(event.created_at)}`,`Carga / romaneio: ${clean(event.loads?.load_number)}`],
  [`Encerramento: ${date(event.resolved_at)}`,`Placa: ${clean(event.vehicles?.plate)}`],
  [`Motorista: ${clean(event.drivers?.name)}`,`Destino: ${clean(detail('stop_name')||detail('cidade'))}`]],{0:{cellWidth:91},1:{cellWidth:91}});
 table([['RELATO / MOTIVO']],[[clean(event.description||detail('notes'))]]);
 if(event.resolution)table([['TRATATIVA / RESOLUÇÃO REGISTRADA']],[[event.resolution]]);
 const fallback=clean(event.fiscal_documents?.invoice_number||detail('invoice_number')||detail('nota'));
 const invoiceRows=invoices.map(i=>[clean(i.invoice_number),clean(i.remitter),clean(i.recipient||event.clients?.company_name),dateOnly(i.issue_date)]);
 if(!invoiceRows.length)invoiceRows.push([fallback,'Não informado',clean(event.clients?.company_name),'Não informado']);
 table([['NOTA FISCAL','FORNECEDOR / REMETENTE','CLIENTE / DESTINATÁRIO','EMISSÃO']],invoiceRows,{0:{cellWidth:23},1:{cellWidth:58},2:{cellWidth:77},3:{cellWidth:24}});
 const itemRows=products.map(p=>[p.invoice||invoices.find(i=>i.id===p.documentId)?.invoice_number||fallback,p.code||'—',p.description,p.unit,fmt(p.quantity),fmt(p.problemQuantity),'']);
 if(itemRows.length)table([['NF','CÓDIGO','PRODUTO INFORMADO','UM','QTD. ITEM','QTD. OCOR.','CONF.']],itemRows,{0:{cellWidth:19},1:{cellWidth:22},2:{cellWidth:72},3:{cellWidth:11},4:{cellWidth:18},5:{cellWidth:20},6:{cellWidth:20}});
 else table([['PRODUTOS / QUANTIDADES']],[[ 'Este registro não contém produtos discriminados com quantidades confirmadas. Consulte o relato e preencha a conferência abaixo.' ]]);
 // A compact, indivisible checking block. Move only it if there is not enough space.
 if(y+51>278){doc.addPage();y=40;}
 doc.setFillColor(238,243,249);doc.rect(14,y,182,8,'F');doc.setTextColor(...navy);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('CONFERÊNCIA NO GALPÃO',17,y+5.5);
 doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(35);
 doc.text('Conferente: ___________________________________    Data / hora: ___________________',14,y+15);
 doc.text('Ajudante: _____________________________________    Volumes conferidos: _____________',14,y+23);
 doc.text('Observações: __________________________________________________________________',14,y+31);
 doc.text('______________________________________________________________________________',14,y+39);
 doc.text('Assinatura: ____________________________________________________________________',14,y+48);
 const count=doc.getNumberOfPages();for(let page=1;page<=count;page++){
  doc.setPage(page);header();doc.setDrawColor(215);doc.line(14,282,196,282);doc.setFontSize(7);doc.setTextColor(...muted);
  doc.text(`Emitido para conferência em ${date(printedAt.toISOString())}`,14,287);doc.text(`Página ${page} de ${count}`,196,287,{align:'right'});
  doc.text('Documento operacional. A impressão não autoriza reentrega nem altera a baixa da nota.',14,291);
 }
 doc.setProperties({title:`Ocorrência ${event.loads?.load_number||event.id.slice(0,8)}`,subject:'Conferência operacional do galpão',creator:'AGVLog'});
 return doc;
}
