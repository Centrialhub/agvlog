import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSonnerToast } from '@/hooks/useSonnerToast';
import { authErrorMessage } from '@/lib/auth/authErrorMessage';
import { edgeFunctionErrorMessage } from '@/lib/supabase/edgeFunctionError';
import { normalizePortalCnpj, portalCnpjLoginEmail, validatePortalNewPassword } from '@/lib/auth/portalCnpjCredentials';
export function PortalCnpjLoginForm({ loading, setLoading }: { loading: boolean; setLoading: (value: boolean) => void }) {
  const toast = useSonnerToast();
  const [cnpj, setCnpj] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      const normalized = normalizePortalCnpj(cnpj);
      if (!creating && password.length === 4) { setCreating(true); return; }
      const loginPassword = creating ? newPassword : password;
      if (creating) {
        validatePortalNewPassword(newPassword, normalized);
        if (newPassword !== confirmation) throw new Error('As senhas precisam ser iguais.');
        const result = await supabase.functions.invoke<{ success?: boolean; error?: string }>('portal-cnpj-activate', {
          body: { cnpj: normalized, initial_password: password, new_password: newPassword },
        });
        if (result.error) throw new Error(await edgeFunctionErrorMessage(result.error, 'Não foi possível criar sua senha.'));
        if (!result.data?.success) throw new Error(result.data?.error || 'Não foi possível criar sua senha.');
        // Preserve the chosen password for retry if activation succeeded but login failed.
        setPassword(newPassword); setCreating(false); setNewPassword(''); setConfirmation('');
        toast.success('Senha criada. Os próximos acessos serão com essa senha.');
      }
      const { error } = await supabase.auth.signInWithPassword({ email: portalCnpjLoginEmail(normalized), password: loginPassword });
      if (error) throw new Error(error.code === 'invalid_credentials' ? 'CNPJ ou senha inválidos. Verifique se a operação liberou seu acesso.' : authErrorMessage(error));
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Não foi possível entrar.'); }
    finally { setLoading(false); }
  };
  return <form onSubmit={submit} className="space-y-4" aria-busy={loading}>
    <div className="space-y-2"><Label htmlFor="portal-cnpj">CNPJ</Label>
      <Input id="portal-cnpj" autoComplete="username" inputMode="numeric" placeholder="00.000.000/0000-00" value={cnpj} onChange={event => setCnpj(event.target.value)} readOnly={creating} required />
    </div>
    {creating ? <>
      <p role="status" className="text-sm text-muted-foreground">Primeiro acesso: crie sua senha para liberar a consulta dos seus dados. Use pelo menos 8 caracteres.</p>
      <div className="space-y-2"><Label htmlFor="portal-new-password">Nova senha</Label><Input id="portal-new-password" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required /></div>
      <div className="space-y-2"><Label htmlFor="portal-confirm-password">Confirmar nova senha</Label><Input id="portal-confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={event => setConfirmation(event.target.value)} required /></div>
    </> : <div className="space-y-2"><Label htmlFor="portal-password">Senha</Label>
      <Input id="portal-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
      <p className="text-xs text-muted-foreground">No primeiro acesso, use os quatro primeiros números do CNPJ. Depois, use a senha que você criou.</p>
    </div>}
    <Button type="submit" className="w-full h-11" disabled={loading}>{loading ? 'Aguarde...' : creating ? 'Criar senha e entrar' : 'Entrar'}</Button>
    {creating && <Button type="button" variant="outline" className="w-full" disabled={loading} onClick={() => { setCreating(false); setNewPassword(''); setConfirmation(''); }}>Voltar</Button>}
    <p className="text-center text-xs text-muted-foreground">Esqueceu a senha ou ainda não tem acesso? Entre em contato com a operação.</p>
  </form>;
}
