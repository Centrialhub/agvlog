import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

// The bootstrap owns controllerchange/reload. This notice only activates a fully
// installed worker after the operator chooses to update; it never clears storage.
export function AppUpdateBanner() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let alive = true;
    let checking = false;
    const inspect = async () => {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const current = await navigator.serviceWorker.getRegistration();
        if (!alive || !current) return;
        if (!current.waiting) await current.update();
        if (alive && current.waiting) setRegistration(current);
      } catch { /* Offline or an unavailable update must not block the current work. */ }
      finally { checking = false; }
    };
    const available = (event: Event) => {
      const current = (event as CustomEvent<{registration?: ServiceWorkerRegistration}>).detail?.registration;
      if (alive && current?.waiting) setRegistration(current);
    };
    window.addEventListener('agvlog:pwa-update', available);
    window.addEventListener('focus', inspect);
    document.addEventListener('visibilitychange', inspect);
    const timer = window.setInterval(inspect, 60_000);
    void inspect(); // Also finds an update announced before this layout mounted.
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('agvlog:pwa-update', available);
      window.removeEventListener('focus', inspect);
      document.removeEventListener('visibilitychange', inspect);
    };
  }, []);

  if (!registration?.waiting) return null;
  return <section role="status" aria-label="Atualização do sistema" className="flex flex-wrap items-center justify-between gap-3 border-b bg-info/15 px-4 py-3 text-sm">
    <div><p className="font-semibold">Nova versão do sistema disponível.</p><p>Salve as edições abertas em todas as abas antes de atualizar.</p>
      {error && <p role="alert">Não foi possível ativar a atualização. Tente novamente.</p>}</div>
    <Button type="button" variant="outline" onClick={() => {
      setError(false);
      try { registration.waiting?.postMessage({ type: 'ACTIVATE_UPDATE' }); }
      catch { setError(true); }
    }}><RefreshCw className="mr-2 h-4 w-4" />Atualizar sistema</Button>
  </section>;
}
