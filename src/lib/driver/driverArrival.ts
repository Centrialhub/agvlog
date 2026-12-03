import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

export async function markDriverArrival(stopId: string) {
  const args = {
    _stop_id: stopId,
    _latitude: null,
    _longitude: null,
    _accuracy_m: null,
  };
  // SQL accepts NULL for optional location; generated Data API types omit nullability.
  const { data, error } = await supabase.rpc('driver_mark_arrival', args as unknown as Database['public']['Functions']['driver_mark_arrival']['Args']);
  if (error) throw error;
  return data;
}
