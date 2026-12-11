import {z} from 'zod';
const id=z.string().guid();
export const approvalItem=z.object({source_item_id:id,item_description:z.string().trim().min(1).max(2000),
  pallet_count:z.number().int().nonnegative(),weight_kg:z.number().finite().nonnegative(),volume_m3:z.number().finite().nonnegative()}).strict();
export const approvalCommand=z.object({tenant_id:id,event_id:id,request_id:id,revision:z.string().regex(/^[a-f0-9]{64}$/),
  reason:z.string().trim().min(5).max(2000),confirmed_not_delivered:z.literal(true),items:z.array(approvalItem).min(1)}).strict();
export type ApprovalCommand=z.infer<typeof approvalCommand>;
const resultSchema=z.object({tenant_id:id,actor_id:id,event_id:id,request_id:id,document_id:id,source_load_id:id,
  status:z.literal('approved'),available_for_planning:z.literal(true),load_id:z.null()}).passthrough();
export type ApprovalResult=z.infer<typeof resultSchema>;
const item=z.object({id,item_description:z.string().nullable(),quantity:z.number().positive(),remaining_quantity:z.number().positive(),
  pallet_count:z.number().nonnegative(),weight_kg:z.number().nonnegative().nullable(),volume_m3:z.number().nonnegative().nullable()}).passthrough();
const review=z.object({tenant_id:id,actor_id:id,event_id:id,approved:z.literal(false),document_id:id,invoice_number:z.string().nullable(),
  load_id:id.nullable(),trip_id:id.nullable(),stop_id:id.nullable(),mode:z.enum(['whole_document','balance']).nullable(),can_approve:z.boolean(),
  blocking_reason:z.string().nullable(),revision:z.string().regex(/^[a-f0-9]{64}$/),items:z.array(item).nullable()}).passthrough();
const contextSchema=z.union([review,z.object({tenant_id:id,actor_id:id,event_id:id,approved:z.literal(true),result:resultSchema})]);
export type ApprovalReview=z.infer<typeof review>;
export function parseApprovalContext(value:unknown,tenant:string,actor:string,event:string){
  const c=contextSchema.parse(value);
  if(c.tenant_id!==tenant||c.actor_id!==actor||c.event_id!==event)throw new Error('A conferência não corresponde à sessão atual.');
  if(c.approved&&(c.result.tenant_id!==tenant||c.result.event_id!==event))throw new Error('A aprovação não corresponde à solicitação.');
  return c;
}
export function parseApprovalResult(value:unknown,command:ApprovalCommand,actor:string){
  const r=resultSchema.parse(value);
  if(r.tenant_id!==command.tenant_id||r.actor_id!==actor||r.event_id!==command.event_id||r.request_id!==command.request_id)
    throw new Error('A aprovação não foi confirmada para este pedido. Recupere o pedido original.');
  return r;
}
export function approvalMessage(error:unknown){
  if(error instanceof z.ZodError)return 'Não foi possível validar a autorização. Atualize a conferência; nenhum pedido incompatível deve ser reenviado.';
  const text=error instanceof Error?error.message:error&&typeof error==='object'&&'message'in error?String(error.message):'';
  if(text.includes('requires_fiscal_review'))return 'Esta nota exige revisão fiscal antes de liberar reentrega. Nenhum documento fiscal foi emitido ou cancelado.';
  if(text.includes('context_changed')||text.includes('allocation_changed')||text.includes('concurrent_change'))return 'A nota ou a solicitação mudou. Atualize a conferência antes de autorizar.';
  if(text.includes('already_approved')||text.includes('already_resolved'))return 'A solicitação já foi tratada. Atualize para conferir o resultado.';
  if(text.includes('not_authorized'))return 'Somente um administrador ativo desta empresa pode autorizar a reentrega.';
  if(text.includes('undelivered_balance'))return 'Não existe saldo não entregue para esta reentrega. Confira o resultado anterior.';
  return text||'Não foi possível confirmar a aprovação. Recupere o mesmo pedido antes de reenviar.';
}
