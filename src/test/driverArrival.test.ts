import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markDriverArrival } from '@/lib/driver/driverArrival';

const mocks = vi.hoisted(() => ({ location: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/driverLocation', () => ({ getCurrentDriverLocation: mocks.location }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
beforeEach(() => {
  mocks.location.mockReset().mockResolvedValue({ latitude: -15.802, longitude: -43.313, accuracyM: 10 });
  mocks.rpc.mockReset().mockResolvedValue({ data: 'arrival', error: null });
});
describe('shared driver arrival frontend request', () => {
  it('sends manual arrival without GPS and returns its event ID', async () => {
    expect(await markDriverArrival('stop')).toBe('arrival');
    expect(mocks.rpc).toHaveBeenCalledWith('driver_mark_arrival', { _stop_id:'stop', _latitude:null, _longitude:null, _accuracy_m:null });
  });
  it('does not depend on location permission', async () => {
    mocks.location.mockRejectedValue(new Error('GPS denied'));
    await expect(markDriverArrival('stop')).resolves.toBe('arrival');
    expect(mocks.location).not.toHaveBeenCalled();
  });
  it('does not report success when the backend rejects the geofence', async () => {
    mocks.rpc.mockResolvedValue({ data:null, error:new Error('Outside geofence') });
    await expect(markDriverArrival('stop')).rejects.toThrow('Outside geofence');
  });
});
