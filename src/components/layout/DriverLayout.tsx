import { DriverMoreMenu } from '@/components/driver/DriverMoreMenu';
import { ChatRecoveryPanel } from '@/components/driver/ChatRecoveryPanel';
import { ReactNode, lazy, Suspense, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import {
  Home,
  MapPin,
  Package,
  PackageCheck,
  MoreHorizontal,
  LogOut,
  Truck,
  MessageSquare,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { DriverPwaInstall } from '@/components/driver/DriverPwaInstall';
import { DriverExpenseSyncAgent } from '@/components/driver/DriverExpenseSyncAgent';
import { DriverDeliverySyncBanner } from '@/components/driver/DriverDeliverySyncBanner';
const DriverOperationalSyncAgent=lazy(()=>import('@/components/driver/DriverOperationalSyncAgent').then(module=>({default:module.DriverOperationalSyncAgent})));
import { DriverAppObservabilityAgent } from '@/components/driver/DriverAppObservabilityAgent';
import { DriverTenantSwitcher } from '@/components/driver/DriverTenantSwitcher';
const DriverIncomingChatNotifications=lazy(()=>import('@/components/driver/DriverIncomingChatNotifications').then(module=>({default:module.DriverIncomingChatNotifications})));

const driverNav: { label: string; href: string; icon: typeof Home; match?: string[] }[] = [
  { label: 'Início', href: '/driver', icon: Home },
  { label: 'Cargas', href: '/driver/loads', icon: Package },
  { label: 'Paradas', href: '/driver/stops', icon: MapPin },
  { label: 'Entregas', href: '/driver/deliveries', icon: PackageCheck },
  { label: 'Chat', href: '/driver/chat', icon: MessageSquare },
  {
    label: 'Mais',
    href: '/driver/journey',
    icon: MoreHorizontal,
    match: ['/driver/journey', '/driver/checklist', '/driver/issues', '/driver/events', '/driver/expenses', '/driver/sync', '/driver/install'],
  },
];

export default function DriverLayout({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const location = useLocation();
  const isOnline = useOnlineStatus();
  useEffect(() => {
    const titles: Record<string, string> = { '/driver': 'Início', '/driver/loads': 'Minhas cargas', '/driver/stops': 'Paradas', '/driver/deliveries': 'Entregas e coletas', '/driver/journey': 'Jornada', '/driver/expenses': 'Despesas', '/driver/checklist': 'Checklist', '/driver/events': 'Eventos', '/driver/issues': 'Ocorrências', '/driver/chat': 'Chat', '/driver/sync': 'Sincronização', '/driver/install':'Instalar aplicativo', '/help': 'Central de ajuda' };
    document.title = (titles[location.pathname] ?? 'Detalhes da viagem') + ' · Motorista · AGVLog';
  }, [location.pathname]);

  const isActive = (href: string, match?: string[]) => {
    if (match && match.some((m) => location.pathname.startsWith(m))) return true;
    if (href === '/driver') return location.pathname === '/driver';
    return location.pathname.startsWith(href);
  };

  return (
    <div className="flex flex-col h-[100dvh] bg-background overscroll-none">
      {/* Top header - minimal, with iOS safe area */}
      <header
        className="flex items-center justify-between px-4 border-b border-border bg-card shrink-0"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="flex items-center gap-2 h-12">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary">
            <Truck className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="font-bold text-base tracking-tight">AGVLog</span>
          <span className="text-xs text-muted-foreground ml-1">Motorista</span>
        </div>
        <button
          onClick={signOut}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors min-h-11 px-2"
          aria-label="Sair"
        >
          <LogOut className="h-4 w-4" />
          Sair
        </button>
      </header>

      <DriverTenantSwitcher />
      <DriverPwaInstall />
      <DriverExpenseSyncAgent />
      <DriverDeliverySyncBanner />
      <Suspense fallback={null}><DriverOperationalSyncAgent /></Suspense>
      <DriverAppObservabilityAgent />
      <Suspense fallback={null}>{!location.pathname.startsWith('/driver/chat')&&<DriverIncomingChatNotifications />}</Suspense>

      {!isOnline && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-warning/15 px-4 py-2 text-center text-xs text-warning-foreground"
        >
          <WifiOff className="h-4 w-4 shrink-0" />
          Sem conexão. A rota permanece disponível; envios pendentes serão sincronizados quando a rede voltar.
        </div>
      )}

      {/* Content area */}
      <main className={location.pathname.startsWith("/driver/chat")?"flex flex-1 min-h-0 flex-col overflow-hidden":"flex-1 overflow-y-auto overscroll-contain"} tabIndex={0} aria-label="Conteúdo do motorista">
        <div className={location.pathname.startsWith("/driver/chat")?"flex min-h-0 flex-1 w-full max-w-lg mx-auto flex-col p-2":"p-4 pb-6 max-w-lg mx-auto"}><ChatRecoveryPanel />{children}</div>
      </main>

      {/* Bottom navigation - mobile style with iOS home-bar safe area */}
      <nav
        aria-label="Navegação do motorista"
        className="shrink-0 border-t border-border bg-card"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex justify-around items-stretch max-w-lg mx-auto">
          {driverNav.map((item) => {
            if (item.label === 'Mais') return <DriverMoreMenu key="more" />;
            const active = isActive(item.href, item.match);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] leading-tight transition-colors min-h-14 active:bg-accent/40',
                  active
                    ? 'text-primary font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
