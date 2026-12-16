import {z} from 'zod';
const counts=z.object({note_count:z.number().int().nonnegative(),delivered:z.number().int().nonnegative(),pending:z.number().int().nonnegative(),not_delivered:z.number().int().nonnegative(),delivery_count:z.number().int().nonnegative(),completed_count:z.number().int().nonnegative()});
const note=z.object({id:z.string().uuid(),client_key:z.string(),invoice_number:z.string().nullable(),recipient:z.string().nullable(),recipient_city:z.string().nullable(),recipient_state:z.string().nullable(),remitter:z.string().nullable(),outcome:z.enum(['pending','delivered','partial_delivery','returned','refused','failed','not_delivered']),occurred_at:z.string().nullable(),reason:z.string().nullable()});
const response=counts.partial().extend({tenant_id:z.string().uuid(),actor_id:z.string().uuid(),updated_at:z.string(),total_count:z.number().int().nonnegative(),summary:counts,rows:z.array(counts.extend({id:z.string().uuid(),load_number:z.string(),status:z.string(),plate:z.string().nullable(),driver_name:z.string().nullable(),notes:z.array(note)}))});
export function parseDeliveryMonitor(value:unknown,tenant:string,actor:string){
 const data=response.parse(value);if(data.tenant_id!==tenant||data.actor_id!==actor||data.rows.length>25)throw new Error('Consulta fora da sessão atual.');
 for(const row of data.rows){if(row.notes.length!==row.note_count||row.delivered+row.pending+row.not_delivered!==row.note_count)throw new Error('Contagem de notas incompatível.');}
 return data;
}
type Note=z.infer<typeof note>;
export function groupMonitorCustomers(notes:Note[]){
 const groups=new Map<string,Note[]>();for(const item of notes)groups.set(item.client_key,[...(groups.get(item.client_key)||[]),item]);return [...groups.entries()];
}
