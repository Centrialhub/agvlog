import { useEffect,useRef,useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, KeyRound, Truck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSonnerToast } from '@/hooks/useSonnerToast';
import { supabase } from '@/integrations/supabase/client';
import { authErrorMessage } from '@/lib/auth/authErrorMessage';
import {createAppClient} from '@/integrations/supabase/createAppClient';
import {initialPasswordLink,preparePasswordLinkRoute,readPasswordLink,type PasswordLink} from '@/lib/auth/passwordLink';
import {passwordActivation} from '@/lib/auth/passwordActivation';

function isStrongPassword(value: string): boolean {
  return value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);
}

export default function SetPassword() {
  const [link,setLink]=useState(initialPasswordLink),[revision,setRevision]=useState(0);
  useEffect(()=>{const changed=()=>{
    const next=readPasswordLink(window.location.href);if(next.kind==='none')return;
    preparePasswordLinkRoute();setLink(next);setRevision(value=>value+1);
  };window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
  return <PasswordForm key={revision} link={link}/>;
}
function PasswordForm({link}:{link:PasswordLink}){
  const toast = useSonnerToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [saving, setSaving] = useState(false);
  const [passwordSaved,setPasswordSaved]=useState(false);
  const [failure,setFailure]=useState('');
  const [recoveryEmail,setRecoveryEmail]=useState('');
  const [recoverySent,setRecoverySent]=useState(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [activate]=useState(()=>{
    let stored:string|null=null;
    const client=createAppClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
      storage:{getItem:()=>stored,setItem:(_key,value)=>{stored=value;},removeItem:()=>{stored=null;}},
      storageKey:'agvlog-password-activation-'+crypto.randomUUID(),autoRefreshToken:false,detectSessionInUrl:false,
    });
    return passwordActivation(link,client.auth);
  });

  const usableLink=link.kind==='otp'||link.kind==='session';
  const valid = usableLink&&(passwordSaved||(isStrongPassword(password) && password === confirmation));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid) return;

    setSaving(true);setFailure('');
    try {
      const activated=await activate(password);if(!mounted.current)return;setPasswordSaved(true);
      const { error } = await supabase.auth.setSession({access_token:activated.access_token,refresh_token:activated.refresh_token});
      if (error) throw error;
      if(!mounted.current)return;toast.success('Senha definida com sucesso.');
      navigate('/', { replace: true });
    } catch (error) {
      const message=authErrorMessage(error, 'Não foi possível concluir agora. Tente novamente; a senha da conta que já estava aberta não será alterada.');
      setFailure(message);toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const recover=async()=>{
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail.trim()))return;
    setSaving(true);setFailure('');
    try{const {error}=await supabase.auth.resetPasswordForEmail(recoveryEmail.trim().toLowerCase(),{redirectTo:new URL('/set-password',window.location.origin).toString()});
      if(error)throw error;setRecoverySent(true);
    }catch(error){setFailure(authErrorMessage(error,'Não foi possível enviar agora. Tente novamente.'));}finally{setSaving(false);}
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary">
            <Truck aria-hidden="true" className="h-6 w-6 text-primary-foreground" />
          </div>
          <h1 className="text-xl font-bold">AGVLog</h1>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound aria-hidden="true" className="h-5 w-5" />Definir senha</CardTitle>
            <CardDescription>Conclua seu convite escolhendo uma senha pessoal.</CardDescription>
          </CardHeader>
          <CardContent>
            {!usableLink ? (
              <div className="space-y-4">
                <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  {link.kind==='error'&&link.code==='otp_expired'
                    ?'Este link expirou ou já foi utilizado. Peça um novo link pessoal ao administrador.'
                    :'Abra o link pessoal recebido da empresa. Se ele não funcionar, peça um novo link ou recupere o acesso pelo seu e-mail.'}
                </div>
                <div className="space-y-2"><Label htmlFor="activation-email">Seu e-mail</Label><Input id="activation-email" type="email" autoComplete="email" value={recoveryEmail} onChange={e=>setRecoveryEmail(e.target.value)}/>
                  <Button type="button" variant="outline" className="w-full" disabled={saving||!recoveryEmail.includes('@')} onClick={()=>void recover()}>{saving?'Enviando…':'Receber novo link por e-mail'}</Button></div>
                {recoverySent?<p role="status" className="text-sm">Se o e-mail tiver acesso cadastrado, você receberá as instruções. Use somente o link mais recente.</p>:null}
                {failure?<p role="alert" className="text-sm text-destructive">{failure}</p>:null}
                <Button className="w-full" onClick={() => navigate('/auth', { replace: true })}>Voltar ao login</Button>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={handleSubmit}>
                <p className="text-sm text-muted-foreground">Escolha sua senha pessoal. A ativação só acontece ao confirmar abaixo, mesmo se outra conta estiver aberta neste navegador.</p>
                {passwordSaved?<p role="status" className="text-sm">Sua senha já foi definida. Tente entrar novamente para concluir.</p>:null}
                {failure?<p role="alert" className="text-sm text-destructive">{failure}</p>:null}
                <div className="space-y-2">
                  <Label htmlFor="new-password">Nova senha</Label>
                  <Input id="new-password" name="new-password" type="password" autoComplete="new-password" disabled={saving||passwordSaved} value={password} onChange={(event) => setPassword(event.target.value)} required />
                  <p className="text-xs text-muted-foreground">Use 12 ou mais caracteres, com maiúscula, minúscula e número.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirmar senha</Label>
                  <Input id="confirm-password" name="confirm-password" type="password" autoComplete="new-password" disabled={saving||passwordSaved} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
                </div>
                {confirmation && password !== confirmation && <p className="text-sm text-destructive">As senhas não coincidem.</p>}
                <Button type="submit" className="w-full" disabled={!valid || saving}>{saving ? 'Concluindo acesso…' : passwordSaved?'Entrar no meu acesso':'Definir senha e entrar'}</Button>
                <Button type="button" variant="ghost" className="w-full" disabled={saving} onClick={()=>navigate('/auth',{replace:true})}>Voltar</Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
