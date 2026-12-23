-- An AFTER INSERT receipt trigger may already attach NFS-e peers to the new
-- version. Copy the old receipt's document snapshots without duplicating those
-- primary keys. No delivery outcome, proof, load or financial writer changes.
do $migration$
declare
  v_definition text;
  v_hash text;
  v_anchor text := 'from public.delivery_receipt_documents where receipt_id=v_old.id;';
begin
  select pg_get_functiondef(oid),md5(regexp_replace(prosrc,'\s+',' ','g'))
    into v_definition,v_hash from pg_proc
    where oid='public.replace_delivery_receipt_v1(uuid,uuid,uuid,text,text,timestamptz)'::regprocedure;
  if v_hash is distinct from 'd9fc71947ebe54bc9238356b5db6ad66'
    or strpos(v_definition,v_anchor)=0 then
    raise exception 'receipt_replacement_source_changed';
  end if;
  execute replace(v_definition,v_anchor,
    'from public.delivery_receipt_documents where receipt_id=v_old.id
    on conflict (receipt_id,document_reference_id) do update
      set document_snapshot=excluded.document_snapshot
      where public.delivery_receipt_documents.tenant_id=excluded.tenant_id;');
end;
$migration$;
