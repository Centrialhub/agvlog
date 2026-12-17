import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { useLoadAggregateCommand } from '@/hooks/useLoadAggregateCommand';
import { useToast } from '@/hooks/use-toast';
import { getErrorMessage } from '@/lib/errors';
import { LOAD_AGGREGATE_STALE_DRAFT_MESSAGE } from '@/lib/loads/loadAggregateOutbox';

const actionLabel: Record<string, string> = {
  create: 'criação', update: 'edição', hold: 'bloqueio', unhold: 'liberação',
  delete: 'exclusão', delete_many: 'exclusão em lote',
};

const fieldLabels: Record<string,string> = {load_number:'Número da carga',origin:'Origem',destination:'Destino',notes:'Observações',operation_type:'Tipo de operação',scheduled_load_at:'Programação',estimated_arrival_at:'Previsão de chegada',actual_load_at:'Data do carregamento',gate_departure_at:'Saída da portaria',arrival_at:'Data da chegada',driver_type:'Tipo de motorista',monitor_responsible:'Responsável pelo monitoramento',sm_manager:'Responsável SM',sm_release:'Liberação SM',monitored:'Monitorada',trailer_plate:'Placa da carreta',ciot:'CIOT',distribution_manifest:'Romaneio de distribuição',shipment_manifest:'Romaneio de expedição',driver_id:'Motorista',vehicle_id:'Veículo',merchandise_value:'Valor da mercadoria',payment_method:'Forma de pagamento'};
const draftValue=(key:string,value:unknown)=>value==null?'Em branco':key==='driver_id'||key==='vehicle_id'?'Seleção preservada; confira o cadastro ao editar.':typeof value==='boolean'?value?'Sim':'Não':key.endsWith('_at')&&typeof value==='string'?new Date(value).toLocaleString('pt-BR'):String(value);

export default function LoadAggregateRecoveryAlert({ loadId }: { loadId?: string } = {}) {
  const command = useLoadAggregateCommand(loadId);
  const { toast } = useToast();
  const drafts = (command.rejectedDrafts || []).filter(row => !loadId || row.payload.action === 'update' && row.payload.load_id === loadId);
  if (!command.pending && !command.recoveryError) return drafts.length ? <details className="rounded border p-3 text-sm"><summary className="cursor-pointer">Rascunhos de edição não aplicados ({drafts.length})</summary><p className="my-2">A carga mudou antes da gravação. Estes rascunhos foram preservados para conferência e não bloqueiam novas edições. Confira a carga atual antes de salvar.</p>{drafts.map(row => <div className="border-t py-2" key={row.payload.request_id}><p>{new Date(row.createdAt).toLocaleString('pt-BR')}</p><dl className="mt-2 grid gap-2">{row.payload.action === 'update' && Object.entries(row.payload.changes).map(([key,value])=><div key={key}><dt className="font-medium">{fieldLabels[key]||'Dado da carga'}</dt><dd className="whitespace-pre-wrap">{draftValue(key,value)}</dd></div>)}</dl></div>)}</details> : null;

  const recover = async () => {
    try {
      await command.recover();
      toast({ title: 'Alteração de carga confirmada' });
    } catch (error: unknown) {
      const rejected = getErrorMessage(error) === LOAD_AGGREGATE_STALE_DRAFT_MESSAGE;
      toast({
        title: rejected ? 'Edição não aplicada — rascunho preservado' : 'Alteração ainda pendente', description: getErrorMessage(error), variant: rejected ? 'default' : 'destructive',
      });
    }
  };

  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>
        {command.recoveryError ? 'Recuperação de carga indisponível' : 'Alteração de carga sem confirmação'}
      </AlertTitle>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>
          {command.recoveryError
            || (command.pending?.payload.action === 'create' ? 'Há uma criação de carga sem confirmação. Recupere o mesmo pedido antes de iniciar outra alteração.' : `Há uma ${actionLabel[command.pending?.payload.action || ''] || 'alteração'} pendente ${loadId ? 'nesta carga' : 'na carga de origem do pedido'}. Recupere o mesmo pedido antes de editar essa carga. As demais cargas não ficam bloqueadas por esta edição.`)}
        </span>
        {command.pending && !command.recoveryError && (
          <>
          {!loadId && 'load_id' in command.pending.payload && <Button type="button" variant="outline" size="sm" asChild><a href={`/loads/${command.pending.payload.load_id}`}>Abrir carga do pedido</a></Button>}
          <Button type="button" variant="outline" size="sm" onClick={recover} disabled={command.isPending}>
            <RefreshCcw className={`mr-2 h-4 w-4 ${command.isPending ? 'animate-spin' : ''}`} />
            Recuperar
          </Button>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
