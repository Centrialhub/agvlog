import {useRef,useState} from 'react';
import {useIsAdmin,useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';
import {useDriverEventCatalog} from '@/hooks/useDriverEventCatalog';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

export function DriverEventCatalogSettings(){
 const {currentTenant}=useTenant();const {user}=useAuth();
 return <DriverEventCatalogEditor key={`${currentTenant?.id}:${user?.id}`}/>;
}
function DriverEventCatalogEditor(){
 const admin=useIsAdmin();const catalog=useDriverEventCatalog();const [label,setLabel]=useState('');
 const requestId=useRef<string|null>(null);const [message,setMessage]=useState('');
 if(!admin)return <p>Somente administradores podem configurar os eventos do motorista.</p>;
 const rows=catalog.data??[];
 return <Card><CardHeader><CardTitle>Eventos do motorista</CardTitle><CardDescription>Cadastre comunicações para a operação. Elas aparecem em Lançar evento no app e não encerram entregas. Solicitar reentrega já está disponível como evento padrão.</CardDescription></CardHeader>
 <CardContent className="space-y-4">
  <form className="space-y-2" onSubmit={event=>{event.preventDefault();if(!requestId.current)requestId.current=crypto.randomUUID();
   catalog.save.mutate({id:requestId.current,label,enabled:true,revision:0},{onSuccess:()=>{setLabel('');requestId.current=null;setMessage('Evento disponível para os motoristas.');}});
  }}><Label htmlFor="driver-event-label">Nome do evento</Label><Input id="driver-event-label" required minLength={3} maxLength={80} value={label} disabled={catalog.save.isPending} onChange={event=>{setLabel(event.target.value);requestId.current=null;setMessage('');}} placeholder="Ex.: Aguardando descarga"/>
   <Button disabled={catalog.save.isPending||label.trim().length<3||catalog.isPending||catalog.isError}>Adicionar evento</Button>
  </form>
  {message&&<p role="status">{message}</p>}
  {(catalog.error||catalog.save.error)&&<p role="alert">{String((catalog.error||catalog.save.error)?.message)} <Button variant="outline" onClick={()=>void catalog.refetch()}>Atualizar lista</Button></p>}
  {catalog.isPending&&<p role="status">Carregando eventos…</p>}
  {rows.map(row=><div key={row.id} className="flex items-center justify-between gap-3 rounded-lg border p-3"><span>{row.label}<small className="ml-2 text-muted-foreground">{row.enabled?'Ativo':'Inativo'}</small></span>
   <Button variant="outline" disabled={catalog.save.isPending} onClick={()=>catalog.save.mutate({...row,enabled:!row.enabled})}>{row.enabled?'Desativar':'Ativar'}</Button></div>)}
  {!catalog.isPending&&!catalog.isError&&!rows.length&&<p>Nenhum evento adicional cadastrado.</p>}
 </CardContent></Card>;
}
