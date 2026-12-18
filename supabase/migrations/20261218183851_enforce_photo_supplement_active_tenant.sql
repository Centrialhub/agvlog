-- Preserve both newly introduced bodies and ACLs, adding the existing application
-- active-tenant boundary before exposing the feature in the frontend.
do $migration$
declare signature text;expected text;condition text;definition text;marker text:=E'\nbegin\n';
begin
 for signature,expected,condition in select * from(values
  ('driver_photo_private.context(uuid,uuid)','11c4b1ea3ce21d59aa6dc4167acea80e','_tenant'),
  ('driver_photo_private.register_photo(jsonb)','7906138745422dd113d4037aa2d8a061','(_payload->>''tenant_id'')::uuid')
 )v(signature,expected,condition) loop
  if (select md5(prosrc) from pg_proc where oid=signature::regprocedure)<>expected then raise exception 'photo_supplement_source_changed';end if;
  definition:=pg_get_functiondef(signature::regprocedure);
  if (length(definition)-length(replace(definition,marker,'')))/length(marker)<>1 then raise exception 'photo_supplement_marker_changed';end if;
  execute replace(definition,marker,marker||' if not coalesce(private.is_request_tenant_member('||condition||'),false) then raise exception ''photo_access_denied'' using errcode=''42501'';end if;'||E'\n');
 end loop;
end;$migration$;
