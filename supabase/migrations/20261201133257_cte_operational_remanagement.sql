-- An issued CT-e is fiscal history, not an operational cargo-composition lock.
-- Preserve the final-result, evidence, tenant, graph, revision and replay guards.
do $patch$
declare sig text;body text;source text;flags constant text:='cte_emitted_at is not null or cte_emitted_outbound_id is not null or nfse_emitted_at is not null';
begin
 foreach sig in array array['public._change_load_documents(uuid,uuid,uuid[],text,jsonb,text,text)','public.replan_load_items(jsonb)'] loop
  select prosrc,pg_get_functiondef(oid) into source,body from pg_proc where oid=to_regprocedure(sig);
  if source is null or (length(source)-length(replace(source,flags,'')))/length(flags)<>1
   or position('replanning_has_delivery_evidence' in source)=0 or position('replanning_requires_fiscal_review' in source)=0
   or position('revision_changed' in source)=0 or position('not_authorized' in source||body)=0 and sig like '%replan_load_items%' then
   raise exception 'cte_operational_remanagement_definition_drift';end if;
  execute replace(body,source,replace(source,flags,'nfse_emitted_at is not null'));
 end loop;
end;
$patch$;
