import {Copy} from 'lucide-react';
import {useToast} from '@/hooks/use-toast';

export function CopyableValue({label,value}:{label:string;value:string|null|undefined}){
  const {toast}=useToast();
  return <span className="inline-flex max-w-full items-start gap-1">
    <span className="select-text break-words">{value||'—'}</span>
    {value?<button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-primary"
      aria-label={`Copiar ${label}`} title={`Copiar ${label}`} onClick={async event=>{
        event.stopPropagation();try{await navigator.clipboard.writeText(value);toast({title:`${label} copiado`});}
        catch{toast({title:'Não foi possível copiar',description:'Selecione o texto e use Ctrl + C.',variant:'destructive'});}
      }}><Copy className="h-3.5 w-3.5"/></button>:null}
  </span>;
}
