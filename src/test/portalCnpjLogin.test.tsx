import { useState } from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalCnpjLoginForm } from '@/components/auth/PortalCnpjLoginForm';
const mock=vi.hoisted(()=>({signIn:vi.fn(),invoke:vi.fn(),error:vi.fn(),success:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{signInWithPassword:mock.signIn},functions:{invoke:mock.invoke}}}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({error:mock.error,success:mock.success})}));
function Story(){const [loading,setLoading]=useState(false);return <PortalCnpjLoginForm loading={loading} setLoading={setLoading}/>;}
const fill=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
beforeEach(()=>{vi.clearAllMocks();mock.invoke.mockResolvedValue({data:{success:true},error:null});mock.signIn.mockResolvedValue({error:null});});
afterEach(cleanup);
async function first(){render(<Story/>);fill('CNPJ','12.345.678/0001-95');fill('Senha','1234');fireEvent.click(screen.getByRole('button',{name:'Entrar'}));await screen.findByLabelText('Nova senha');}
it('opens mandatory password creation without an Auth call or any bootstrap session',async()=>{
 await first();expect(mock.signIn).not.toHaveBeenCalled();expect(mock.invoke).not.toHaveBeenCalled();
 fill('Nova senha','Chosen-New-Password-123!');fill('Confirmar nova senha','Chosen-New-Password-123!');fireEvent.click(screen.getByRole('button',{name:'Criar senha e entrar'}));
 await waitFor(()=>expect(mock.signIn).toHaveBeenCalledWith({email:'12345678000195@cliente.agvlog.invalid',password:'Chosen-New-Password-123!'}));
 expect(mock.invoke).toHaveBeenCalledWith('portal-cnpj-activate',{body:{cnpj:'12345678000195',initial_password:'1234',new_password:'Chosen-New-Password-123!'}});
});
it('refuses mismatched confirmation and never starts activation',async()=>{
 await first();fill('Nova senha','Chosen-New-Password-123!');fill('Confirmar nova senha','Different-Password-123!');fireEvent.click(screen.getByRole('button',{name:'Criar senha e entrar'}));
 await waitFor(()=>expect(mock.error).toHaveBeenCalledWith('As senhas precisam ser iguais.'));expect(mock.invoke).not.toHaveBeenCalled();
});
it('preserves the chosen password for login retry after activation succeeded',async()=>{
 mock.signIn.mockResolvedValueOnce({error:{code:'invalid_credentials'}}).mockResolvedValueOnce({error:null});
 await first();fill('Nova senha','Chosen-New-Password-123!');fill('Confirmar nova senha','Chosen-New-Password-123!');fireEvent.click(screen.getByRole('button',{name:'Criar senha e entrar'}));
 await waitFor(()=>expect(mock.signIn).toHaveBeenCalledTimes(1));fireEvent.click(await screen.findByRole('button',{name:'Entrar'}));await waitFor(()=>expect(mock.signIn).toHaveBeenCalledTimes(2));expect(mock.invoke).toHaveBeenCalledTimes(1);
});
it('uses the chosen password directly on subsequent logins',async()=>{
 render(<Story/>);fill('CNPJ','12345678000195');fill('Senha','My-Existing-Password!');fireEvent.click(screen.getByRole('button',{name:'Entrar'}));
 await waitFor(()=>expect(mock.signIn).toHaveBeenCalledWith({email:'12345678000195@cliente.agvlog.invalid',password:'My-Existing-Password!'}));expect(mock.invoke).not.toHaveBeenCalled();
});
