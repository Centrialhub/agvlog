import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {LoadPhotoSupplements} from '@/components/driver/LoadPhotoSupplements';
import type {PhotoDraft} from '@/lib/driver/loadPhotoSupplements';
const m=vi.hoisted(()=>({actor:'20000000-0000-4000-8000-000000000001',rows:[] as PhotoDraft[],photos:[] as Array<{id:string;path:string;created_at:string}>,upload:vi.fn(),register:vi.fn()}));
const tenant='10000000-0000-4000-8000-000000000001',actor='20000000-0000-4000-8000-000000000001',load='30000000-0000-4000-8000-000000000001',doc='40000000-0000-4000-8000-000000000001';
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:m.actor}})}));vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:tenant}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:vi.fn(),storage:{from:vi.fn()}}}));vi.mock('@/lib/uploadPolicy',()=>({validateUploadContent:vi.fn().mockResolvedValue('image/jpeg')}));
vi.mock('@/lib/driver/loadPhotoSupplements',async original=>{const actual=await original<typeof import('@/lib/driver/loadPhotoSupplements')>();return {...actual,
 getPhotoContext:async(t:string,a:string)=>({version:1,tenant_id:t,actor_id:a,loads:a===actor?[{id:load,load_number:'20260963',can_upload:true,documents:[{id:doc,invoice_number:'123',recipient:'Cliente QA',status:'delivered',photos:[...m.photos]}]}]:[]}),
 photoDraftStore:{exists:async()=>m.rows.length>0,list:async(t:string,a:string)=>m.rows.filter(r=>r.tenantId===t&&r.actorId===a),put:async(row:PhotoDraft)=>{m.rows=[...m.rows.filter(r=>r.requestId!==row.requestId),row];},remove:async(id:string)=>{m.rows=m.rows.filter(r=>r.requestId!==id);}},
 uploadPhotoDraft:(row:PhotoDraft)=>m.upload(row),registerPhotoDraft:(row:PhotoDraft)=>m.register(row),
};});
let client:QueryClient;const originalLocks=Object.getOwnPropertyDescriptor(navigator,'locks'),originalOnline=Object.getOwnPropertyDescriptor(navigator,'onLine');
beforeEach(()=>{vi.clearAllMocks();m.actor=actor;m.rows=[];m.photos=[];client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_key:string,fn:()=>unknown)=>fn()}});Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
 m.upload.mockImplementation(async(row:PhotoDraft)=>{expect(m.rows.find(r=>r.requestId===row.requestId)?.blob.size).toBeGreaterThan(0);return [tenant,'load-photo-supplements',actor,load,doc,row.requestId,'photo.jpg'].join('/');});
 m.register.mockImplementation(async(row:PhotoDraft)=>{m.photos.push({id:'60000000-0000-4000-8000-000000000001',path:row.path!,created_at:new Date().toISOString()});return {version:1,tenant_id:tenant,actor_id:actor,load_id:load,document_id:doc,request_id:row.requestId,photo_id:m.photos[0].id,path:row.path,status:'confirmed',delivery_outcomes_preserved:true};});
});
afterEach(()=>{cleanup();client.clear();if(originalLocks)Object.defineProperty(navigator,'locks',originalLocks);else Reflect.deleteProperty(navigator,'locks');if(originalOnline)Object.defineProperty(navigator,'onLine',originalOnline);else Reflect.deleteProperty(navigator,'onLine');});
const show=(readOnly=false)=>render(<QueryClientProvider client={client}><LoadPhotoSupplements readOnly={readOnly} loadId={readOnly?load:undefined}/></QueryClientProvider>);
it('shows the explicitly released old load, lets the driver select its note and photo, and confirms only the attachment',async()=>{
 show();const input=await screen.findByLabelText('Tirar ou escolher foto da NF 123');expect(screen.getByText(/Carga 0963/)).toBeInTheDocument();
 fireEvent.change(input,{target:{files:[new File(['image'],'canhoto.jpg',{type:'image/jpeg'})]}});
 await screen.findByText('Foto anexada à NF 123. Baixas preservadas.');expect(m.register).toHaveBeenCalledOnce();expect(m.rows).toHaveLength(0);
 expect(await screen.findByRole('button',{name:'Ver foto 1'})).toBeInTheDocument();expect(m.register.mock.calls[0][0]).not.toHaveProperty('outcome');
});
it('shows the confirmed attachment to the operator without upload controls or a new registration',async()=>{
 m.photos=[{id:'60000000-0000-4000-8000-000000000001',path:'stored/photo.jpg',created_at:new Date().toISOString()}];show(true);
 expect(await screen.findByRole('button',{name:'Ver foto 1'})).toBeInTheDocument();expect(screen.queryByLabelText('Tirar ou escolher foto da NF 123')).not.toBeInTheDocument();expect(m.upload).not.toHaveBeenCalled();expect(m.register).not.toHaveBeenCalled();
});
it('does not expose the previous driver pending photo after an account switch',async()=>{
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});m.rows=[{version:1,tenantId:tenant,actorId:actor,loadId:load,documentId:doc,requestId:'50000000-0000-4000-8000-000000000001',invoice:'123',blob:new Blob(['saved']),name:'photo.jpg',type:'image/jpeg',path:null,createdAt:new Date().toISOString()}];
 const view=show();await screen.findByText('1 foto(s) salva(s) neste aparelho aguardando confirmação.');m.actor='20000000-0000-4000-8000-000000000002';
 view.rerender(<QueryClientProvider client={client}><LoadPhotoSupplements/></QueryClientProvider>);await waitFor(()=>expect(screen.queryByText(/Carga 0963/)).not.toBeInTheDocument());
 expect(screen.queryByText('1 foto(s) salva(s) neste aparelho aguardando confirmação.')).not.toBeInTheDocument();expect(m.rows).toHaveLength(1);expect(m.upload).not.toHaveBeenCalled();
});
