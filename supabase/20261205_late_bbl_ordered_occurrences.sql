-- Preserve every repeated statement occurrence. Only the existing late-BBL
-- case resolver writes; the planner is read-only and never invents a clock.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
alter table public.late_bbl_resolution_batches
 add column if not exists matcher_version text not null default 'unique-v1';

create or replace function public.late_bbl_ordered_occurrence_plan(p_file_id uuid,p_rows jsonb)
returns jsonb language plpgsql stable security definer
set search_path=public,pg_temp as $plan$
declare
 f record; r jsonb; prev jsonb; c jsonb; a jsonb; g record;
 cases jsonb; anchors jsonb:='[]'; plan jsonb:='[]'; choices jsonb;
 chosen jsonb;
 low_time text; high_time text; last_time text; last_row int:=0;
 n int; k int; amount numeric; signed_amount numeric;
begin
 select sf.*,b.business_date,b.company batch_company,o.rows stored_rows
 into f from public.source_files sf join public.mail_batches b on b.id=sf.batch_id
 join public.source_file_ocr o on o.source_file_id=sf.id where sf.id=p_file_id;
 if not found or upper(coalesce(nullif(f.company,''),f.batch_company)) not in('AT4','SK8')
 or f.kind<>'stm_pdf' or f.parsed is distinct from true or f.parse_error is not null
 or p_rows is distinct from f.stored_rows or jsonb_typeof(p_rows)<>'array'
 or jsonb_array_length(p_rows)<3 or f.row_count is distinct from jsonb_array_length(p_rows) then return '[]';end if;
 if not exists(select 1 from public.daily_recon_jobs j
 where j.company=upper(coalesce(nullif(f.company,''),f.batch_company))
 and j.business_date=f.business_date and not j.is_archived
 and j.status in('completed','needs_review') and j.rerun_requested_at is null
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not p_file_id=any(coalesce((select file_ids from public.recon_runs where id=j.last_run_id),'{}'::uuid[]))
 and not exists(select 1 from public.audit_run_holds h where h.company=j.company and h.business_date=j.business_date and h.paused))
 or exists(select 1 from (select * from public.audit_source_revisions v where v.source_file_id=p_file_id order by revision desc limit 1) v
 where coalesce(v.excluded,false) or coalesce(v.replacement_file_id,p_file_id)<>p_file_id
 or coalesce(v.kind,f.kind)<>f.kind or coalesce(v.company,f.company,f.batch_company)<>coalesce(f.company,f.batch_company)
 or coalesce(v.business_date,f.business_date)<>f.business_date) then return '[]';end if;

 -- Physical source order and the full balance chain are mandatory. A missing,
 -- reversed, duplicated, fee-filtered or discontinuous row cannot prove order.
 for r in select value from jsonb_array_elements(p_rows) loop
  if coalesce(r->>'bank','')<>'BBL' or r->>'noTime' is distinct from 'true'
  or r->>'date' is distinct from f.business_date::text
  or coalesce(r->>'company',coalesce(f.company,f.batch_company))<>coalesce(f.company,f.batch_company)
  or coalesce(r->>'rowNo','')!~'^[0-9]+$' or (r->>'rowNo')::int<=last_row
  or coalesce(r->>'account','')!~'^[0-9]{9,15}$'
  or (prev is not null and r->>'account' is distinct from prev->>'account')
  or coalesce(r->>'direction','') not in('deposit','withdraw')
  or coalesce(r->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$'
  or coalesce(r->>'balance','')!~'^-?[0-9]+([.][0-9]{1,2})?$'
  or coalesce(r->>'isBankCharge','false')='true' then return '[]';end if;
  amount:=(r->>'amount')::numeric;
  if amount<=0 then return '[]';end if;
  signed_amount:=case r->>'direction' when 'deposit' then amount else -amount end;
  if prev is not null and (r->>'balance')::numeric<>(prev->>'balance')::numeric+signed_amount then return '[]';end if;
  last_row:=(r->>'rowNo')::int;prev:=r;
 end loop;

 -- Include protected/closed candidates too: filtering them out must never make
 -- an ambiguous group appear unique. Only an exact immutable ledger is an anchor.
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'amount',e.system_amount,
 'direction',case e.direction when 'ฝาก' then 'deposit' when 'ถอน' then 'withdraw' end,
 'time',case when e.bo_date=f.business_date and e.bo_time::text~'^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$' then e.bo_time::text else null end,
 'allowed',e.status='open' and e.resolved_at is null and e.manual_pair_id is null and e.case_closure_request_id is null
 and to_jsonb(e)->>'governance_request_id' is null
 and not exists(select 1 from public.late_bbl_resolution_items i where i.exception_id=e.id),
 'status',e.status,'closure_rule',e.closure_rule,'late_file',e.late_bbl_source_file_id)),'[]')
 into cases from public.exceptions e where e.company=upper(coalesce(nullif(f.company,''),f.batch_company))
 and e.business_date=f.business_date and e.account=prev->>'account'
 and upper(coalesce(e.bank,'BBL')) in('BBL','ธนาคารกรุงเทพ')
 and e.ex_type in('missing_stm','cross_day') and e.superseded_by_exception_id is null
 and public.late_bbl_case_is_current(e.id);

 for r in select value from jsonb_array_elements(p_rows) loop
  select count(*),jsonb_agg(x) into n,choices from jsonb_array_elements(cases) x
  where x->>'direction'=r->>'direction' and (x->>'amount')::numeric=(r->>'amount')::numeric;
  chosen:=null;
  if n=1 and (select count(*) from jsonb_array_elements(p_rows) x where x->>'direction'=r->>'direction' and (x->>'amount')::numeric=(r->>'amount')::numeric)=1
  and choices->0->>'allowed'='true' then chosen:=choices->0;end if;
  select x into c from jsonb_array_elements(cases) x
  join public.late_bbl_resolution_items i on i.exception_id=(x->>'id')::uuid
  where i.source_file_id=p_file_id and i.source_row=(r->>'rowNo')::int and i.evidence=r
  and i.amount=(r->>'amount')::numeric and i.account=r->>'account' and i.direction=r->>'direction'
  and x->>'status'='closed' and x->>'closure_rule'='late-bbl-exact-open-case-v1' and x->>'late_file'=p_file_id::text;
  if found then chosen:=c;end if;
  if chosen is not null then
   if chosen->>'time' is null or (last_time is not null and chosen->>'time'<last_time) then return '[]';end if;
   anchors:=anchors||jsonb_build_array(jsonb_build_object('row',(r->>'rowNo')::int,'id',chosen->>'id','time',chosen->>'time'));
   last_time:=chosen->>'time';
  end if;
 end loop;
 if jsonb_array_length(anchors)<2 then return '[]';end if;

 for g in
  select jr->>'direction' direction,(jr->>'amount')::numeric amount,
   (select max((ja->>'row')::int) from jsonb_array_elements(anchors) ja where (ja->>'row')::int<(jr->>'rowNo')::int) lo,
   (select min((ja->>'row')::int) from jsonb_array_elements(anchors) ja where (ja->>'row')::int>(jr->>'rowNo')::int) hi,
   jsonb_agg(jr->'rowNo' order by (jr->>'rowNo')::int) source_rows
  from jsonb_array_elements(p_rows) jr
  where not exists(select 1 from jsonb_array_elements(anchors) ja where ja->>'row'=jr->>'rowNo')
  and not exists(select 1 from public.late_bbl_resolution_items i where i.source_file_id=p_file_id and i.source_row=(jr->>'rowNo')::int)
  group by 1,2,3,4
 loop
  select ja->>'time' into low_time from jsonb_array_elements(anchors) ja where (ja->>'row')::int=g.lo;
  select ja->>'time' into high_time from jsonb_array_elements(anchors) ja where (ja->>'row')::int=g.hi;
  select coalesce(jsonb_agg(x order by x->>'time'),'[]') into choices from jsonb_array_elements(cases) x
  where x->>'direction'=g.direction and (x->>'amount')::numeric=g.amount
  and not exists(select 1 from jsonb_array_elements(anchors) ja where ja->>'id'=x->>'id')
  and (x->>'time' is null or ((low_time is null or x->>'time'>=low_time) and (high_time is null or x->>'time'<=high_time)));
  n:=jsonb_array_length(choices);
  if n<>jsonb_array_length(g.source_rows) or n=0
  or exists(select 1 from jsonb_array_elements(choices) x where x->>'allowed' is distinct from 'true' or x->>'time' is null)
  or (select count(distinct x->>'time') from jsonb_array_elements(choices) x)<>n then continue;end if;
  for k in 0..n-1 loop
   plan:=plan||jsonb_build_array(jsonb_build_object('row',g.source_rows->k,'id',choices->k->>'id',
    'time',choices->k->>'time','before_row',g.lo,'after_row',g.hi,'method','ordered-balance-v2'));
  end loop;
 end loop;
 -- Reject conflicting allocations or ordering between different amount groups.
 if (select count(distinct x->>'id') from jsonb_array_elements(plan) x)<>jsonb_array_length(plan) then return '[]';end if;
 last_time:=null;
 for a in select x from jsonb_array_elements(anchors||plan) x order by (x->>'row')::int loop
  if last_time is not null and a->>'time'<last_time then return '[]';end if;
  last_time:=a->>'time';
 end loop;
 return plan;
end $plan$;
revoke all on function public.late_bbl_ordered_occurrence_plan(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.late_bbl_ordered_occurrence_plan(uuid,jsonb) to service_role;

do $migration$
declare src text; old text; replacement text;
begin
 src:=pg_get_functiondef('public.apply_late_bbl_case_resolution(uuid,jsonb,text)'::regprocedure);
 if position('-- ordered_bbl_occurrences_v2' in src)=0 then
  old:='normalized_account text;';
  if position(old in src)=0 then raise exception 'Missing BBL declaration anchor';end if;
  src:=replace(src,old,E'ordered_plan jsonb; ordered_match jsonb; review_rows jsonb;\n normalized_account text;');
  old:=$old$if found and existing.outcome in ('completed','review') then return to_jsonb(existing)||jsonb_build_object('idempotent',true);end if;$old$;
  if position(old in src)=0 then raise exception 'Missing BBL idempotency anchor';end if;
  src:=replace(src,old,$new$-- ordered_bbl_occurrences_v2
 if found and (existing.outcome='completed' or (existing.outcome='review' and existing.matcher_version='ordered-v2')) then
 return to_jsonb(existing)||jsonb_build_object('idempotent',true);end if;
 review_rows:=rows;
 if existing.outcome='review' and (v_parse_error is not null or not f.parsed or f.parse_error is not null
 or f.row_count is distinct from jsonb_array_length(rows)
 or not exists(select 1 from public.source_file_ocr o where o.source_file_id=p_file_id and o.rows=review_rows)) then
 raise exception 'Reviewed BBL evidence changed; review source before retry';end if;$new$);
  old:='for row_data in select value from jsonb_array_elements(rows) loop';
  if position(old in src)=0 then raise exception 'Missing BBL row loop anchor';end if;
  src:=replace(src,old,$new$-- Serialize against primary-job changes; existing case row locks remain.
 perform 1 from public.daily_recon_jobs j where j.company=upper(coalesce(nullif(f.company,''),b.company)) and j.business_date=b.business_date for update;
 ordered_plan:=public.late_bbl_ordered_occurrence_plan(p_file_id,rows);
 for row_data in select value from jsonb_array_elements(rows) loop
 ordered_match:=null;$new$);
  old:=$q$if row_no<1 then unmatched_count:=unmatched_count+1;continue;end if;$q$;
  src:=replace(src,old,old||E'\n if exists(select 1 from public.late_bbl_resolution_items i where i.source_file_id=p_file_id and i.source_row=row_no and i.evidence=row_data) then continue;end if;');
  old:=$old$if candidate_count<>1 then
 if candidate_count>1 then ambiguous_count:=ambiguous_count+1;else unmatched_count:=unmatched_count+1;end if;
 continue;
 end if;$old$;
  if position(old in src)=0 then raise exception 'Missing BBL candidate guard anchor';end if;
  src:=replace(src,old,'');
  old:=$old$if reciprocal_count<>1 then ambiguous_count:=ambiguous_count+1;continue;end if;$old$;
  if position(old in src)=0 then raise exception 'Missing BBL reciprocal guard anchor';end if;
  src:=replace(src,old,$new$if candidate_count<>1 or reciprocal_count<>1 then
 select x into ordered_match from jsonb_array_elements(ordered_plan) x where (x->>'row')::int=row_no;
 if ordered_match is null then
 if candidate_count>0 then ambiguous_count:=ambiguous_count+1;else unmatched_count:=unmatched_count+1;end if;
 continue;end if;
 candidate_id:=(ordered_match->>'id')::uuid;
 end if;$new$);
  old:=$q$select * into candidate from public.exceptions where id=candidate_id and status='open' for update;$q$;
  if position(old in src)=0 then raise exception 'Missing BBL locked-case guard anchor';end if;
  src:=replace(src,old,$new$select * into candidate from public.exceptions
 where id=candidate_id and status='open' and resolved_at is null
 and manual_pair_id is null and case_closure_request_id is null
 and to_jsonb(exceptions)->>'governance_request_id' is null
 and superseded_by_exception_id is null
 and not exists(select 1 from public.late_bbl_resolution_items i where i.exception_id=candidate_id)
 for update;$new$);
  old:=$q$jsonb_build_object('source_file_id',p_file_id,'source_row',row_no,'amount',row_amount,'account',normalized_account)$q$;
  if position(old in src)=0 then raise exception 'Missing BBL audit anchor';end if;
  src:=replace(src,old,old||$q$||jsonb_build_object('matching_proof',ordered_match)$q$);
  old:=$q$update public.late_bbl_resolution_batches set outcome=case when ambiguous_count>0 then 'review' else 'completed' end,$q$;
  if position(old in src)=0 then raise exception 'Missing BBL finalization anchor';end if;
  src:=replace(src,old,$new$select count(*) into closed_count from public.late_bbl_resolution_items where source_file_id=p_file_id;
 update public.late_bbl_resolution_batches set matcher_version='ordered-v2',outcome=case when ambiguous_count>0 then 'review' else 'completed' end,$new$);
  execute src;
 end if;
 src:=pg_get_functiondef('public.pending_late_bbl_files(integer)'::regprocedure);
 old:=$q$and (x.source_file_id is null or x.outcome='error')$q$;
 replacement:=$q$and (x.source_file_id is null or x.outcome='error' or (x.outcome='review' and x.matcher_version<>'ordered-v2'))$q$;
 if position(replacement in src)=0 then
  if position(old in src)=0 then raise exception 'Missing BBL retry queue anchor';end if;
  execute replace(src,old,replacement);
 end if;
end $migration$;
notify pgrst,'reload schema';
commit;
