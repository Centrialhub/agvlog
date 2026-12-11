import { describe, expect, it } from 'vitest';
import {
  hasDriverLoadTransitMismatch,
  isDriverTripStarted,
  normalizeDriverTrip,
  resolveCanonicalTripLink,
  selectDriverCurrentTrip,
  type DriverTripQueryRow,
} from '@/lib/driverTrip';

const baseTrip: Omit<DriverTripQueryRow, 'dispatch_trip_loads'> = {
  id: 'trip-1',
  tenant_id: 'tenant-1',
  driver_id: 'driver-1',
  vehicle_id: null,
  tracker_link_id: null,
  load_id: null,
  status: 'in_transit',
  notes: null,
  planned_start_at: null,
  planned_end_at: null,
  actual_start_at: null,
  actual_end_at: null,
  created_by: null,
  created_at: '2026-08-26T00:00:00Z',
  updated_at: '2026-08-26T00:00:00Z',
  vehicles: null,
};

describe('driver trip canonical load relation', () => {
  it('uses dispatch_trip_loads when the legacy load_id is absent', () => {
    const trip = normalizeDriverTrip({
      ...baseTrip,
      dispatch_trip_loads: [{
        load_id: 'load-1',
        loads: {
          id: 'load-1',
          load_number: '1003',
          origin: 'Montes Claros',
          destination: 'Januária',
          status: 'in_transit',
        },
      }],
    });

    expect(trip.loads?.id).toBe('load-1');
    expect(trip.loads?.load_number).toBe('1003');
  });

  it('selects the canonical link matching the legacy primary load when present', () => {
    const trip = normalizeDriverTrip({
      ...baseTrip,
      load_id: 'load-2',
      dispatch_trip_loads: [
        {
          load_id: 'load-1',
          loads: { id: 'load-1', load_number: '1003', origin: null, destination: null, status: 'in_transit' },
        },
        {
          load_id: 'load-2',
          loads: { id: 'load-2', load_number: '1012', origin: null, destination: null, status: 'in_transit' },
        },
      ],
    });

    expect(trip.loads?.id).toBe('load-2');
  });

  it('returns an explicit null load when no canonical link exists', () => {
    const trip = normalizeDriverTrip({ ...baseTrip, load_id: 'legacy-only', dispatch_trip_loads: [] });

    expect(trip.loads).toBeNull();
  });

  it('resolves the active trip from canonical load links', () => {
    const link = resolveCanonicalTripLink([
      { dispatch_trip_id: 'finished-trip', dispatch_trips: { status: 'completed' } },
      { dispatch_trip_id: 'active-trip', dispatch_trips: { status: 'in_transit' } },
    ], ['planned', 'in_transit']);

    expect(link?.dispatch_trip_id).toBe('active-trip');
  });

  it('requires both a started status and actual start timestamp', () => {
    expect(isDriverTripStarted('in_transit', '2026-08-29T12:00:00Z')).toBe(true);
    expect(isDriverTripStarted('in_progress', '2026-08-29T12:00:00Z')).toBe(true);
    expect(isDriverTripStarted('in_transit', null)).toBe(false);
    expect(isDriverTripStarted('in_transit')).toBe(false);
    expect(isDriverTripStarted('planned', null)).toBe(false);
  });

  it('prioritizes the latest running assignment and uses start time only for ties',()=>{
    const planned={...baseTrip,id:'planned',status:'planned',dispatch_trip_loads:[]};
    const running={...baseTrip,id:'running',status:'in_transit',dispatch_trip_loads:[]};
    expect(selectDriverCurrentTrip([planned,running])?.id).toBe('running');
    expect(selectDriverCurrentTrip([running,{...running,id:'other',status:'in_progress',actual_start_at:'2099-01-01T00:00:00Z'}])?.id).toBe('other');
  });

  it('does not let an older trip started later take over the current load',()=>{
    const current={...baseTrip,id:'current',created_at:'2026-12-08T19:32:50Z',actual_start_at:'2026-12-09T15:28:00Z',dispatch_trip_loads:[]};
    const old={...baseTrip,id:'old',created_at:'2026-12-08T19:32:01Z',actual_start_at:'2026-12-09T17:01:52Z',dispatch_trip_loads:[]};
    expect(selectDriverCurrentTrip([old,current])?.id).toBe('current');
    expect(selectDriverCurrentTrip([current,old])?.id).toBe('current');
  });

  it('flags an in-transit load whose trip was not started', () => {
    expect(hasDriverLoadTransitMismatch('in_transit', {
      dispatch_trip_id: 'trip-1',
      dispatch_trips: { status: 'planned', actual_start_at: null },
    })).toBe(true);
    expect(hasDriverLoadTransitMismatch('in_transit', {
      dispatch_trip_id: 'trip-1',
      dispatch_trips: { status: 'in_transit', actual_start_at: '2026-08-29T12:00:00Z' },
    })).toBe(false);
  });
});

it('never selects completed or cancelled trips as current',()=>{
 const finished={...baseTrip,status:'completed',dispatch_trip_loads:[]};
 const planned={...baseTrip,id:'this-week',status:'planned',dispatch_trip_loads:[]};
 expect(selectDriverCurrentTrip([finished,planned])?.id).toBe('this-week');
 expect(selectDriverCurrentTrip([finished,{...finished,status:'cancelled'}])).toBeNull();
});
