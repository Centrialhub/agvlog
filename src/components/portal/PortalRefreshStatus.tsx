import { Activity, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

interface Props {
  sources: Array<{ dataUpdatedAt?: number; isFetching?: boolean; error?: unknown }>;
  onRefresh: () => void;
}

export function PortalRefreshStatus({ sources, onRefresh }: Props) {
  const online = useOnlineStatus();
  const refreshing = sources.some(source => source.isFetching);
  const failed = sources.some(source => source.error);
  const timestamps = sources.map(source => source.dataUpdatedAt ?? 0);
  const lastUpdated = timestamps.length && timestamps.every(Boolean) ? Math.min(...timestamps) : 0;
  const message = !online ? 'Sem conexão · os dados podem estar desatualizados'
    : failed ? 'Atualização incompleta · tente novamente'
    : refreshing ? 'Consultando a operação…'
    : lastUpdated ? `Última consulta completa às ${new Date(lastUpdated).toLocaleTimeString('pt-BR')}`
    : 'Aguardando a primeira consulta';

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card/80 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p role="status" className="flex items-center gap-2 text-sm font-medium">
          {online ? <Activity aria-hidden="true" className="h-4 w-4 text-primary" /> : <WifiOff aria-hidden="true" className="h-4 w-4 text-amber-600" />}
          {message}
        </p>
        <p className="text-xs text-muted-foreground">Atualização automática a cada 30s. Reflete os registros enviados pela operação e pelo motorista.</p>
      </div>
      <Button variant="outline" disabled={!online || refreshing} onClick={onRefresh} className="shrink-0 gap-2">
        <RefreshCw aria-hidden="true" className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
        Atualizar painel
      </Button>
    </div>
  );
}
