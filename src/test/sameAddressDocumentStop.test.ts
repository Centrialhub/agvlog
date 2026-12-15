import {expect,it} from 'vitest';
import {sameAddressDocumentStops,pendingDocumentAddresses} from '@/lib/loads/sameAddressDocumentStop';
import {isDocumentChangePayload} from '@/lib/loads/documentChanges';
import {compositionMutationError} from '@/lib/loads/compositionMutation';
const load='95000000-0000-4000-8000-000000000001',trip='95000000-0000-4000-8000-000000000002';
const stop={id:'95000000-0000-4000-8000-000000000003',dispatch_trip_id:trip,status:'pending',stop_order:11,
 destination:'Cliente QA',latitude:-16,longitude:-44,actual_arrival_at:null,actual_departure_at:null,location_source:'address_geocoded'};
const context=(row:unknown=stop)=>({graph:{loads:[{id:load,trip_id:trip}],stops:[row]}});
it('uses the existing new-stop payload, with explicit point selection and without copying proof or arrival',()=>{
 const [choice]=sameAddressDocumentStops(context(),load);
 expect(choice.target).toMatchObject({mode:'new',client_id:null,latitude:-16,longitude:-44,location_source:'map_selected',location_audit:{source_stop_id:stop.id}});
 expect(choice.target).not.toHaveProperty('actual_arrival_at');
 expect(isDocumentChangePayload({tenant_id:load,load_id:load,document_ids:[stop.id],action:'attach',revision:'a'.repeat(64),reason:'Complemento',target_stop:choice.target})).toBe(true);
});
it.each([{status:'arrived'},{actual_arrival_at:'2026-12-15T10:00:00Z'},{actual_departure_at:'2026-12-15T10:00:00Z'},
 {dispatch_trip_id:'another'},{latitude:null},{longitude:NaN},{latitude:91},{longitude:-181}])('excludes an ineligible source point %j',delta=>{
 expect(sameAddressDocumentStops(context({...stop,...delta}),load)).toEqual([]);
});
it('does not offer a point from another load or malformed context',()=>{
 expect(sameAddressDocumentStops(context(),'another')).toEqual([]);expect(sameAddressDocumentStops(null,load)).toEqual([]);
});
it('explains the supplier refusal without treating it as a pending write',()=>{
 expect(compositionMutationError({code:'23514',message:'finance_delivery_mixed_suppliers'})).toMatchObject({outcome:'rejected',message:expect.stringContaining('outro fornecedor')});
});

it('keeps a pending address with no point selectable for explicit location confirmation',()=>{
 expect(pendingDocumentAddresses(context({...stop,latitude:null,longitude:null}),load)).toEqual([{id:stop.id,order:11,destination:'Cliente QA'}]);
 expect(pendingDocumentAddresses(context(),load)).toEqual([]);
 expect(pendingDocumentAddresses(context({...stop,status:'arrived',latitude:null}),load)).toEqual([]);
 expect(pendingDocumentAddresses(context({...stop,dispatch_trip_id:'other',latitude:null}),load)).toEqual([]);
});
