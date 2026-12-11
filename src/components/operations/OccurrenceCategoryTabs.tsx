import { OCCURRENCE_CATEGORIES, matchesOccurrenceCategory, type OccurrenceCategory } from '@/lib/operationalEvents/occurrenceCategories';
import type { OperationalEvent } from '@/hooks/useOperationalEvents';

export function OccurrenceCategoryTabs({value,onChange,events,unavailable}:{
  value:OccurrenceCategory;onChange:(value:OccurrenceCategory)=>void;
  events:OperationalEvent[];unavailable:boolean;
}) {
  return <div className="space-y-2">
    <div role="tablist" aria-label="Tipos de ocorrência" className="flex flex-wrap gap-2">
      {OCCURRENCE_CATEGORIES.map(category=><button key={category.id} type="button" role="tab"
        aria-selected={value===category.id} tabIndex={value===category.id?0:-1} onClick={()=>onChange(category.id)}
        onKeyDown={event=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
          event.preventDefault();
          const tabs=Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')??[]);
          const index=tabs.indexOf(event.currentTarget);
          const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
          tabs[next]?.focus();onChange(OCCURRENCE_CATEGORIES[next].id);
        }}
        className={`rounded-lg border px-3 py-2 text-sm transition-colors ${value===category.id?'border-primary bg-primary text-primary-foreground shadow-sm':'bg-background hover:bg-muted'}`}>
        {category.label} <span className="ml-1 text-xs opacity-80">{unavailable?'—':events.filter(event=>matchesOccurrenceCategory(event,category.id)).length}</span>
      </button>)}
    </div>
    <p className="text-xs text-muted-foreground">Contagens conforme os filtros da consulta. Baixas comuns ficam em Entregues; solicitações personalizadas ficam em Outras.</p>
  </div>;
}
