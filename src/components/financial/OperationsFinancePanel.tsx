import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useFinanceAccess } from '@/hooks/useFinanceLedger';
import { readOperationsOverview } from '@/lib/financial/operationsOverview';
import { formatFinanceCents } from '@/lib/financial/ledgerContract';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const statuses: Record<string, string> = { planned: 'Planejada', in_progress: 'Em trânsito', in_transit: 'Em trânsito', completed: 'Concluída', cancelled: 'Cancelada', dispatched: 'Despachada' };
export function OperationsFinancePanel({ tenant, actor }: { tenant: string; actor: string }) {
  const access = useFinanceAccess();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['finance-operations', tenant, actor, page],
    enabled: access.data === true && !access.isError && !access.isFetching,
    queryFn: () => readOperationsOverview(tenant, page), retry: false,
    refetchOnWindowFocus: true, refetchInterval: 60000 });
  if (access.isError) return <p role="alert">Não foi possível verificar a permissão financeira. <Button variant="outline" onClick={() => void access.refetch()}>Tentar novamente</Button></p>;
  if (access.isPending || access.isFetching) return <p role="status">Verificando acesso financeiro…</p>;
  if (!access.data) return <p role="alert">Seu perfil não possui acesso financeiro.</p>;
  const data = !query.isFetching && !query.error ? query.data : undefined;
  return <section aria-label="Financeiro das viagens" className="min-w-0 space-y-4 rounded-xl border p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Operação e financeiro, juntos</h2>
      <p className="text-sm text-muted-foreground">CT-es, títulos e gastos vinculados às viagens. Atualização automática a cada minuto.</p></div>
      <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>Atualizar viagens</Button></div>
    <nav aria-label="Rotina financeira" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <Button asChild variant="outline"><Link to="/financial/fiscal-queue">1. Conferir CT-es e NFS-es</Link></Button>
      <Button asChild variant="outline"><Link to="/financial/recorded-expenses">2. Lançar gastos da viagem</Link></Button>
      <Button asChild variant="outline"><Link to="/driver-settlements">3. Conferir acertos</Link></Button>
      <Button asChild variant="outline"><Link to="/financial/movements">4. Conferir envios e pagamentos</Link></Button>
    </nav>
    {query.isFetching && <p role="status">Atualizando vínculos financeiros…</p>}
    {query.error && <p role="alert">Não foi possível conferir os vínculos das viagens. Os valores anteriores foram ocultados. Tente atualizar novamente.</p>}
    {data && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['CT-es autorizados', data.coverage.authorized_cte, '/financial/fiscal-queue'],
          ['CT-es sem título vinculado', data.coverage.cte_without_title, '/financial/fiscal-queue'],
          ['Contas a pagar sem viagem', data.coverage.payables_without_trip, '/payables'],
          ['Títulos a receber sem viagem', data.coverage.titles_without_trip, '/receivables'],
        ].map(([label, value, path]) => <Link key={String(label)} to={String(path)} className="rounded-lg border p-3 hover:bg-muted"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-semibold">{value}</p></Link>)}
      </div>
      <p className="text-sm">CT-es recebidos: <strong>{data.coverage.received_cte_references}</strong> documento(s) de referência importado(s). Confira em <Link className="underline" to="/ingestion">Importação de documentos</Link>. Quando houver uma obrigação com a transportadora, registre-a em <Link className="underline" to="/payables">Contas a pagar</Link>; a referência de subcontratação sozinha não gera dívida.</p>
      {!!data.coverage.shared_titles && <p role="status" className="rounded border border-amber-300 p-3 text-sm">{data.coverage.shared_titles} título(s) vinculado(s) a mais de uma viagem. Seus valores ficam fora dos totais por viagem até a conferência, para evitar duplicidade.</p>}
      <div className="rounded border"><Table scrollLabel="Financeiro por viagem — role para ver todas as colunas"><TableHeader><TableRow>
        <TableHead>Cargas / motorista</TableHead><TableHead>Viagem</TableHead><TableHead>Títulos vinculados</TableHead><TableHead>Gastos em lote</TableHead><TableHead>Despesas do motorista</TableHead><TableHead>Acerto / contas</TableHead>
      </TableRow></TableHeader><TableBody>{data.rows.map(row => <TableRow key={row.id}>
        <TableCell><p className="font-medium">{row.loads || 'Sem carga vinculada'}</p><p>{row.driver_name || 'Sem motorista'} · {row.plate || 'Sem placa'}</p><p className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleDateString('pt-BR')}</p></TableCell>
        <TableCell>{statuses[row.status] || row.status}</TableCell>
        <TableCell><Link to="/receivables" className="underline">{formatFinanceCents(row.receivable_cents)}</Link><p className="text-xs">{row.title_count} título(s){row.shared_title_count > 0 && ` · ${row.shared_title_count} compartilhado(s), valor excluído`}</p></TableCell>
        <TableCell><Link to="/financial/recorded-expenses" className="underline">{formatFinanceCents(row.recorded_cost_cents)}</Link></TableCell>
        <TableCell><Link to="/expense-approval" className="underline">{row.driver_pending_count} pendente(s)</Link><p className="text-xs">{row.driver_approved_count} aprovada(s)</p></TableCell>
        <TableCell><Link to="/driver-settlements" className="underline">{row.settlement_count} acerto(s)</Link>{row.settlement_needs_review > 0 && <p className="text-xs text-amber-700">{row.settlement_needs_review} para conferir</p>}<p className="text-xs">{row.payable_count} conta(s) a pagar vinculada(s)</p></TableCell>
      </TableRow>)}{!data.rows.length && <TableRow><TableCell colSpan={6}>Nenhuma viagem registrada nesta empresa.</TableCell></TableRow>}</TableBody></Table></div>
      <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button><span className="text-sm">Página {page} · {data.total_trips} viagem(ns)</span><Button variant="outline" disabled={page * data.page_size >= data.total_trips} onClick={() => setPage(page + 1)}>Próxima</Button></div>
      <p className="text-xs text-muted-foreground">Visão de todas as viagens; os filtros abaixo pertencem aos resumos do período. Títulos mostram o valor nominal vinculado, sem afirmar recebimento. Gastos em lote usam o custo vigente e excluem gastos associados a despesas antigas, exibidas na conferência própria. Contas a pagar, adiantamentos e acertos não são somados novamente como custo. Esta visão não calcula lucro nem saldo bancário.</p>
    </>}
  </section>;
}
