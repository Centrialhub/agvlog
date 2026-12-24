import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import SetPassword from '@/pages/SetPassword';
const m=vi.hoisted(()=>({link:{kind:'otp',token:'synthetic-token',type:'invite'} as Record<string,string>,verify:vi.fn(),privateSession:vi.fn(),privateUpdate:vi.fn(),promote:vi.fn(),sharedUpdate:vi.fn(),reset:vi.fn(),config:vi.fn()}));
vi.mock('@/lib/auth/passwordLink',()=>({get initialPasswordLink(){return m.link;},readPasswordLink:()=>m.link,preparePasswordLinkRoute:vi.fn()}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({success:vi.fn(),error:vi.fn()})}));
vi.mock('@/integrations/supabase/createAppClient',()=>({createAppClient:(_url:string,_key:string,options:unknown)=>{m.config(options);return {auth:{verifyOtp:m.verify,getSession:m.privateSession,updateUser:m.privateUpdate,setSession:vi.fn()}};}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{setSession:m.promote,updateUser:m.sharedUpdate,resetPasswordForEmail:m.reset}}}));
const staff={id:'staff',email:'staff@example.test'},session={user:staff,access_token:'staff-access',refresh_token:'staff-refresh'};
beforeEach(()=>{vi.clearAllMocks();m.link={kind:'otp',token:'synthetic-token',type:'invite'};
 m.verify.mockResolvedValue({data:{user:staff,session},error:null});m.privateSession.mockResolvedValue({data:{session},error:null});
 m.privateUpdate.mockResolvedValue({data:{user:staff},error:null});m.promote.mockResolvedValue({error:null});m.reset.mockResolvedValue({error:null});
});afterEach(cleanup);
function show(){render(<MemoryRouter initialEntries={['/set-password']}><Routes><Route path="/set-password" element={<SetPassword/>}/><Route path="/" element={<h1>Acesso individual</h1>}/></Routes></MemoryRouter>);}
function fill(){fireEvent.change(screen.getByLabelText('Nova senha'),{target:{value:'ColaboradorSeguro12'}});fireEvent.change(screen.getByLabelText('Confirmar senha'),{target:{value:'ColaboradorSeguro12'}});}
it('activates only on human submission in a private client and never calls updateUser on the shared admin client',async()=>{
 show();expect(m.verify).not.toHaveBeenCalled();expect(m.config).toHaveBeenCalledWith(expect.objectContaining({detectSessionInUrl:false,autoRefreshToken:false}));
 fill();fireEvent.click(screen.getByRole('button',{name:'Definir senha e entrar'}));await screen.findByRole('heading',{name:'Acesso individual'});
 expect(m.privateUpdate).toHaveBeenCalledWith({password:'ColaboradorSeguro12'});expect(m.sharedUpdate).not.toHaveBeenCalled();
 expect(m.promote).toHaveBeenCalledWith({access_token:'staff-access',refresh_token:'staff-refresh'});
});
it('keeps an expired link from editing a logged-in account and offers non-enumerating email recovery',async()=>{
 m.link={kind:'error',code:'otp_expired'};show();expect(screen.getByText(/Este link expirou/)).toBeVisible();expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Seu e-mail'),{target:{value:'staff@example.test'}});fireEvent.click(screen.getByRole('button',{name:'Receber novo link por e-mail'}));
 await screen.findByRole('status');expect(m.reset).toHaveBeenCalled();expect(m.sharedUpdate).not.toHaveBeenCalled();expect(m.promote).not.toHaveBeenCalled();
});
it('retries only session entry if the password was saved but returning to the app failed',async()=>{
 m.promote.mockResolvedValueOnce({error:new Error('Conexão perdida')});show();fill();fireEvent.click(screen.getByRole('button',{name:'Definir senha e entrar'}));
 await screen.findByText('Sua senha já foi definida. Tente entrar novamente para concluir.');expect(screen.getByLabelText('Nova senha')).toBeDisabled();
 fireEvent.click(screen.getByRole('button',{name:'Entrar no meu acesso'}));await waitFor(()=>expect(m.promote).toHaveBeenCalledTimes(2));
 expect(m.privateUpdate).toHaveBeenCalledTimes(1);expect(m.verify).toHaveBeenCalledTimes(1);
});
it('accepts a replacement invitation pasted into the same previously-expired browser tab',async()=>{
 m.link={kind:'error',code:'otp_expired'};show();expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
 m.link={kind:'otp',token:'replacement-invite',type:'invite'};fireEvent(window,new HashChangeEvent('hashchange'));
 expect(await screen.findByLabelText('Nova senha')).toBeEnabled();expect(m.verify).not.toHaveBeenCalled();
 fill();fireEvent.click(screen.getByRole('button',{name:'Definir senha e entrar'}));await screen.findByRole('heading',{name:'Acesso individual'});
 expect(m.verify).toHaveBeenCalledWith({token_hash:'replacement-invite',type:'invite'});
});
