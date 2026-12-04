import { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: string;
  isLoading?: boolean;
  emphasis?: 'primary' | 'success' | 'warning';
  description?: string;
}

export function PortalKpiCard({ label, value, icon: Icon, tone = 'text-muted-foreground', isLoading, emphasis, description }: Props) {
  const highlight = emphasis === 'primary' ? 'border-primary/20 bg-gradient-to-br from-primary to-blue-800 text-white shadow-[0_8px_24px_-12px_hsl(var(--primary)/0.6)]'
    : emphasis === 'success' ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-card dark:border-emerald-900 dark:from-emerald-950'
    : emphasis === 'warning' ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-card dark:border-amber-900 dark:from-amber-950'
    : '';
  return (
    <Card className={cn('relative overflow-hidden rounded-xl motion-safe:animate-fade-in motion-safe:transition-[transform,box-shadow] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5 hover:shadow-md', highlight)}>
      <CardContent className="relative p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <span className={cn('text-xs font-medium leading-5', emphasis === 'primary' ? 'text-white/85' : 'text-muted-foreground')}>{label}</span>
          <span className={cn('rounded-lg p-2', emphasis === 'primary' ? 'bg-white/15' : 'bg-muted/70')}>
            <Icon aria-hidden="true" className={cn('h-4 w-4', emphasis === 'primary' ? 'text-white' : tone)} />
          </span>
        </div>
        <p className={cn('mt-2 font-bold tracking-tight tabular-nums', emphasis ? 'text-4xl' : 'text-2xl')}>
          {isLoading ? '—' : typeof value === 'number' ? value.toLocaleString('pt-BR') : value}
        </p>
        {description && <p className={cn('mt-1 text-[11px] leading-4', emphasis === 'primary' ? 'text-white/75' : 'text-muted-foreground')}>{description}</p>}
      </CardContent>
    </Card>
  );
}
