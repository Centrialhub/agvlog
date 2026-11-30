import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useSonnerToast } from '@/hooks/useSonnerToast';
interface Client { id: string; company_name: string; tax_id: string | null }
interface Enrollment { cnpj: string; status: 'not_enabled' | 'pending' | 'activated' }
export function PortalCnpjAccess({ tenantId, clients }: { tenantId: string; clients: Client[] }) {
  const [clientId, setClientId] = useState('');
  const [saving, setSaving] = useState(false);
  const active = useRef(true);
  const toast = useSonnerToast();
  const queryClient = useQueryClient();
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const read = async (enable = false): Promise<Enrollment> => {
    const { data, error } = await supabase.rpc('manage_portal_cnpj_enrollment_v1' as never,
      { _tenant_id: tenantId, _client_id: clientId, _enable: enable } as never);
    if (error) throw error;
    return data as unknown as Enrollment;
  };
  const status = useQuery({ queryKey: ['portal-cnpj-enrollment', tenantId, clientId], queryFn: () => read(), enabled: !!clientId });
  const enable = async () => {
    if (saving || !clientId) return;
    setSaving(true);
    try {
      await read(true);
      void queryClient.invalidateQueries({ queryKey: ['portal-cnpj-enrollment', tenantId, clientId] });
      if (active.current) toast.success('Primeiro acesso liberado. Envie ao cliente o link, seu CNPJ e a orientação da senha inicial.');
    } catch (cause) { if (active.current) toast.error(cause instanceof Error ? cause.message : 'Não foi possível liberar o acesso.'); }
    finally { if (active.current) setSaving(false); }
  };
  return <Card><CardHeader className="pb-3"><CardTitle className="text-base">Acesso do cliente por CNPJ</CardTitle></CardHeader><CardContent className="space-y-3">
    <p className="text-sm text-muted-foreground">Libere somente o cliente desejado. Ele usará os quatro primeiros números do CNPJ uma única vez e criará sua senha antes de consultar qualquer dado. O acesso começa somente para consulta e download de documentos.</p>
    <Label htmlFor="cnpj-portal-client">Cliente e CNPJ</Label>
    <select id="cnpj-portal-client" className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={clientId} disabled={saving} onChange={event => setClientId(event.target.value)}>
      <option value="">Selecione o cliente</option>
      {clients.filter(client => client.tax_id?.replace(/\D/g, '').length === 14).map(client => <option key={client.id} value={client.id}>{client.company_name} — {client.tax_id}</option>)}
    </select>
    {status.isFetching && <p className="text-sm">Conferindo acesso...</p>}
    {status.isError && <p role="alert" className="text-sm text-destructive">{status.error instanceof Error ? status.error.message : 'Não foi possível conferir o acesso.'}</p>}
    {status.data?.status === 'pending' && <p role="status" className="text-sm">Liberado. Aguardando o cliente criar sua senha no primeiro acesso.</p>}
    {status.data?.status === 'activated' && <p role="status" className="text-sm">Senha já criada. Para alterar permissões ou suspender o acesso, use a lista abaixo.</p>}
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => void enable()} disabled={saving || !clientId || status.isFetching || status.isError || status.data?.status !== 'not_enabled'}>{saving ? 'Liberando...' : 'Liberar primeiro acesso por CNPJ'}</Button>
      <Button variant="outline" disabled={status.data?.status !== 'pending' && status.data?.status !== 'activated'} onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}/auth?access=client`).then(() => toast.success('Link do cliente copiado.'), () => toast.error('Não foi possível copiar o link.'));
      }}>Copiar link de acesso</Button>
    </div>
  </CardContent></Card>;
}
