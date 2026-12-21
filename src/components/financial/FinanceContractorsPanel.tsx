import {useQuery} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from '@/components/ui/table';
import {readContractorGroups} from '@/lib/financial/contractors';
import {formatFinanceCents} from '@/lib/financial/ledgerContract';
export function FinanceContractorsPanel({tenant,actor,from,to,onSelect}:{tenant:string;actor:string;from:string|null;to:string|null;onSelect:(id:string)=>void}){
 const query=useQuery({queryKey:['finance-contractor-groups',tenant,actor,from,to],queryFn:()=>readContractorGroups(tenant,actor,from,to),retry:false});
 const data=!query.isFetching&&!query.isError?query.data:undefined;
 return <section aria-label="Financeiro por cliente contratante" className="space-y-3 rounded-xl border p-4">
  <div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-semibold">Financeiro por cliente contratante</h2>
   <p className="text-sm text-muted-foreground">Cada contratante reúne as suas notas e os destinatários atendidos. Clique para filtrar os resumos financeiros.</p></div>
   <Button variant="outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Atualizar contratantes</Button></div>
  {query.isFetching&&<p role="status">Agrupando por contratante…</p>}
  {query.isError&&<p role="alert">Não foi possível conferir os contratantes. Atualize a consulta.</p>}
  {data&&<><Table><TableHeader><TableRow><TableHead>Cliente contratante</TableHead><TableHead>NF-es</TableHead><TableHead>Destinatários</TableHead><TableHead>Títulos</TableHead><TableHead>Valor dos títulos</TableHead><TableHead>Saldo a receber</TableHead></TableRow></TableHeader>
   <TableBody>{data.rows.map(row=><TableRow key={row.id}><TableCell><Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={()=>onSelect(row.id)}>{row.name}</Button><p className="text-xs text-muted-foreground">{row.tax_id}</p></TableCell>
    <TableCell>{row.document_count}</TableCell><TableCell>{row.recipient_count}</TableCell><TableCell>{row.portfolio.total_titles}</TableCell>
    <TableCell>{row.portfolio.totals_valid&&row.portfolio.nominal_cents!==null?formatFinanceCents(row.portfolio.nominal_cents):'Requer conferência'}</TableCell>
    <TableCell>{row.portfolio.totals_valid&&row.portfolio.open_cents!==null?formatFinanceCents(row.portfolio.open_cents):'Requer conferência'}</TableCell></TableRow>)}
    {!data.rows.length&&<TableRow><TableCell colSpan={6}>Nenhum contratante cadastrado.</TableCell></TableRow>}</TableBody></Table>
   {!!(data.unassigned_documents||data.unassigned_titles)&&<p role="status" className="rounded border p-3 text-sm">Contratante a identificar: {data.unassigned_documents} NF-e(s) e {data.unassigned_titles} título(s). Permanecem na consulta geral; não foram atribuídos a um destinatário automaticamente.</p>}
  </>}
  <p className="text-xs text-muted-foreground">NF-es pela data de emissão; títulos pela data de criação, no período selecionado. Valor da mercadoria não é receita de frete. O agrupamento comercial preserva o pagador registrado em cada título.</p>
 </section>;
}
