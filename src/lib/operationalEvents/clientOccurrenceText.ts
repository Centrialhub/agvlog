import type {OperationalEvent} from '@/hooks/useOperationalEvents';

const labels:Record<string,string>={delivered:'Entrega registrada',returned:'Devolução',refused:'Recusa',avaria:'Avaria',outros:'Outra ocorrência',solicitar_desconto:'Solicitação de desconto',atualizar_boleto:'Atualização de boleto',coleta_realizada:'Coleta realizada'};
type ClientOccurrence=Pick<OperationalEvent,'event_type'|'report_details'|'created_at'|'clients'|'loads'|'drivers'|'description'|'resolved_at'|'resolution'|'fiscal_documents'>;
export function clientOccurrenceText(event:ClientOccurrence,label?:string):string{
 const details=event.report_details&&typeof event.report_details==='object'&&!Array.isArray(event.report_details)?event.report_details:{};
 const text=(key:string)=>typeof details[key]==='string'?String(details[key]).trim():'';
 const lines=[`Ocorrência: ${text('label')||text('event_label')||label||labels[event.event_type]||event.event_type.replace(/_/g,' ')}`];
 const add=(name:string,value:string|null|undefined)=>{if(value?.trim())lines.push(`${name}: ${value.trim()}`);};
 add('Registrada em',new Date(event.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}));
 add('Cliente',event.clients?.company_name||text('razao_social'));add('NF',event.fiscal_documents?.invoice_number||text('nota')||text('invoice_number'));
 add('Carga',event.loads?.load_number);add('Destino',text('stop_name')||text('cidade'));add('Motorista',event.drivers?.name);
 lines.push('', 'Relato:',event.description?.trim()||text('notes')||'Detalhes não informados.');
 const items=Array.isArray(details.returned_product_rows)?details.returned_product_rows:[];
 for(const item of items){if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.description!=='string')continue;
  const quantity=typeof item.quantity_returned==='number'?item.quantity_returned:null;
  lines.push(`• ${item.description}${quantity!==null?` — quantidade informada: ${quantity}`:''}${typeof item.unit==='string'?` ${item.unit}`:''}${typeof item.invoice_number==='string'?` · NF ${item.invoice_number}`:''}`);
 }
 lines.push('',`Situação: ${event.resolved_at?'tratada pela operação':'em análise pela operação'}.`);
 add('Retorno da operação',event.resolution);
 return lines.join('\n');
}
