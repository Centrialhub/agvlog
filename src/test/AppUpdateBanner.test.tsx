import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppUpdateBanner } from '@/components/layout/AppUpdateBanner';

const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (original) Object.defineProperty(navigator, 'serviceWorker', original);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
});
function serviceWorker(registration: unknown) {
  const getRegistration = vi.fn().mockResolvedValue(registration);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration } });
  return getRegistration;
}
it('finds an update announced before mount and activates only after the operator chooses, preserving pending data', async () => {
  const postMessage = vi.fn(); const update = vi.fn();
  serviceWorker({ waiting: { postMessage }, update });
  localStorage.setItem('pending-command', 'preserved request');
  render(<AppUpdateBanner />);
  const button = await screen.findByRole('button', { name: 'Atualizar sistema' });
  expect(postMessage).not.toHaveBeenCalled(); expect(update).not.toHaveBeenCalled();
  expect(screen.getByText(/Salve as edições abertas em todas as abas/)).toBeInTheDocument();
  fireEvent.click(button);
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ACTIVATE_UPDATE' });
  expect(localStorage.getItem('pending-command')).toBe('preserved request');
});
it('checks for a new worker when the layout opens and handles a later installed update without automatic activation', async () => {
  const registration = { waiting: null as null | { postMessage: ReturnType<typeof vi.fn> }, update: vi.fn().mockResolvedValue(undefined) };
  const getRegistration = serviceWorker(registration); const view = render(<AppUpdateBanner />);
  await waitFor(() => expect(registration.update).toHaveBeenCalledOnce());
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  registration.waiting = { postMessage: vi.fn() };
  fireEvent(window, new CustomEvent('agvlog:pwa-update', { detail: { registration } }));
  expect(await screen.findByRole('button', { name: 'Atualizar sistema' })).toBeEnabled();
  expect(registration.waiting.postMessage).not.toHaveBeenCalled();
  view.unmount(); const calls = getRegistration.mock.calls.length; fireEvent.focus(window);
  expect(getRegistration).toHaveBeenCalledTimes(calls);
});
it('keeps the application usable when update checks fail offline', async () => {
  const update = vi.fn().mockRejectedValue(new Error('offline'));
  serviceWorker({ waiting: null, update }); render(<AppUpdateBanner />);
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});
it('allows retry when the waiting worker cannot receive the activation request', async () => {
  const postMessage = vi.fn().mockImplementationOnce(() => { throw new Error('worker unavailable'); });
  serviceWorker({ waiting: { postMessage }, update: vi.fn() }); render(<AppUpdateBanner />);
  fireEvent.click(await screen.findByRole('button', { name: 'Atualizar sistema' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível ativar');
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar sistema' }));
  expect(postMessage).toHaveBeenCalledTimes(2); expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
