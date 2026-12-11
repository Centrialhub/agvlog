import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverDeliveryLoadSelector } from '@/components/driver/deliveries/DriverDeliveryLoadSelector';

const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error:false, more:true,
  next:vi.fn(),refetch:vi.fn(),hook:vi.fn() }));
vi.mock('@/hooks/useDriverLoadHistory',()=>({useDriverLoadHistory:(input:unknown)=>{state.hook(input);return {
  data:{items:state.rows},isError:state.error,isLoading:false,hasNextPage:state.more,
  isFetchingNextPage:false,fetchNextPage:state.next,refetch:state.refetch,
};}}));
vi.mock('@/hooks/useDebouncedValue',()=>({useDebouncedValue:(value:string)=>value}));
afterEach(cleanup);
beforeEach(()=>{
  vi.clearAllMocks();state.error=false;state.more=true;
  state.rows=[
    {id:'load-new',load_number:'20260985',status:'in_transit',destination:'Salinas',dispatch_trip_loads:[{dispatch_trip_id:'trip-new'}]},
    {id:'load-old',load_number:'20260959',status:'in_transit',destination:'Januária',dispatch_trip_loads:[{dispatch_trip_id:'trip-old'}]},
    {id:'load-done',load_number:'20260960',status:'delivered',destination:'Montes Claros',dispatch_trip_loads:[{dispatch_trip_id:'trip-done'}]},
  ];
});
it('allows explicit access to another running load and completed history without auto-switching',()=>{
  const select=vi.fn();
  render(<DriverDeliveryLoadSelector driverId="driver" tripId="trip-new" online onSelect={select}/>);
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole('option',{name:/20260960/})).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Carga para dar baixa'),{target:{value:'trip-old'}});
  expect(select).toHaveBeenCalledWith('trip-old');
  fireEvent.change(screen.getByLabelText('Carga para dar baixa'),{target:{value:'trip-done'}});
  expect(select).toHaveBeenLastCalledWith('trip-done');
});
it('searches all statuses, exposes pagination and preserves a selected load outside the page',()=>{
  render(<DriverDeliveryLoadSelector driverId="driver" tripId="outside-page" loadNumber="900" online onSelect={vi.fn()}/>);
  expect(screen.getByRole('combobox')).toHaveValue('outside-page');
  fireEvent.change(screen.getByLabelText('Buscar carga para dar baixa'),{target:{value:'Januária'}});
  expect(state.hook).toHaveBeenLastCalledWith({driverId:'driver',search:'Januária',status:null});
  fireEvent.click(screen.getByRole('button',{name:'Carregar mais cargas'}));
  expect(state.next).toHaveBeenCalledOnce();
});
it('shows the current load automatically and allows returning to it after a manual selection',()=>{
  const select=vi.fn();
  const view=render(<DriverDeliveryLoadSelector driverId="driver" tripId="trip-new" loadNumber="20260985" automatic online onSelect={select}/>);
  expect(screen.getByRole('combobox')).toHaveValue('');
  expect(screen.getByRole('option',{name:'Carga atual · 20260985'})).toBeInTheDocument();
  view.rerender(<DriverDeliveryLoadSelector driverId="driver" tripId="trip-old" online onSelect={select}/>);
  fireEvent.change(screen.getByRole('combobox'),{target:{value:''}});
  expect(select).toHaveBeenCalledWith('');
});
it('hides stale history on failure and blocks switching during a form or offline',()=>{
  const select=vi.fn();state.error=true;
  const view=render(<DriverDeliveryLoadSelector driverId="driver" tripId="trip-new" online disabled onSelect={select}/>);
  expect(screen.queryByRole('option',{name:/20260959/})).not.toBeInTheDocument();
  expect(screen.getByRole('combobox')).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Tentar carregar cargas novamente'}));
  expect(state.refetch).toHaveBeenCalledOnce();
  view.rerender(<DriverDeliveryLoadSelector driverId="driver" tripId="trip-new" online={false} onSelect={select}/>);
  expect(screen.getByRole('combobox')).toBeDisabled();
  expect(select).not.toHaveBeenCalled();
});
