-- Extend only the reviewed read-only invoice snapshot. Retain ACL, invoker mode and tenant guards.
do $migration$
declare old_body text; definition text; replacement text;
begin
 select replace(prosrc,chr(13),'') into old_body from pg_proc
 where oid='public.get_load_romaneio_items_v1(uuid,uuid[])'::regprocedure;
 if md5(old_body) is distinct from 'ec1f0fee16378596772bb3dac7c4f347' then
  raise exception 'romaneio_reader_source_changed';
 end if;
 definition:=pg_get_functiondef('public.get_load_romaneio_items_v1(uuid,uuid[])'::regprocedure);
 replacement:=replace(definition,'''recipient'',f.recipient,''recipient_city'',f.recipient_city',
  '''recipient'',f.recipient,''recipient_cnpj'',f.recipient_cnpj,''client_id'',f.client_id,''recipient_city'',f.recipient_city');
 if replacement=definition then raise exception 'romaneio_reader_identity_anchor_missing';end if;
 execute replacement;
end;$migration$;
