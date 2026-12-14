/** Emitted only after the server has accepted this immutable delivery request. */
export const DRIVER_DELIVERY_CONFIRMED='agvlog:driver-delivery-confirmed';
export interface DriverDeliveryConfirmation {tenantId:string;actorId:string;stopId:string;requestId:string}
export function notifyDeliveryConfirmed(detail:DriverDeliveryConfirmation){
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(DRIVER_DELIVERY_CONFIRMED,{detail}));
}
