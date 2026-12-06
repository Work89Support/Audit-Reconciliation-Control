-- Append-only review cases for unpaired late BBL source occurrences.
-- Never matches a BO, rewrites a run, changes an existing case or reopens it.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
create table if not exists public.late_bbl_review_items(
 source_file_id uuid not null references public.source_files(id),
 source_row integer not null check(source_row>0),
 exception_id uuid not null references public.exceptions(id),
 company text not null, business_date date not null,
 checksum text not null, evidence jsonb not null,
 created_at timestamptz not null default now(),
 primary key(source_file_id,source_row),
 unique(company,business_date,checksum,source_row),
 unique(exception_id)
);
alter table public.late_bbl_review_items enable row level security;
revoke all on public.late_bbl_review_items from public,anon,authenticated;

-- Historical native-PDF imports may not have a binary checksum. Preserve
-- that original metadata; use an explicitly named stored-evidence fingerprint
-- over the complete persisted parse/text/file shape for review idempotency.
create or replace function public.late_bbl_review_fingerprint(p_file_id uuid)
returns text language sql stable security definer set search_path=public,pg_temp as $fingerprint$
 select case when nullif(trim(f.checksum),'') is not null then 'file:'||f.checksum
 else 'stored-evidence:'||md5(jsonb_build_object('rows',o.rows,'text',coalesce(o.extracted_text,''),
  'size',f.size_bytes,'mime',f.mime_type)::text) end
 from public.source_files f join public.source_file_ocr o on o.source_file_id=f.id
 where f.id=p_file_id and jsonb_typeof(o.rows)='array' and jsonb_array_length(o.rows)>0
$fingerprint$;
revoke all on function public.late_bbl_review_fingerprint(uuid) from public,anon,authenticated;
grant execute on function public.late_bbl_review_fingerprint(uuid) to service_role;

create or replace function public.materialize_late_bbl_review_cases(p_file_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $review$
declare
 f record; j public.daily_recon_jobs; r jsonb; s jsonb; prior record;
 candidates uuid[]; eid uuid; n integer:=0; reused integer:=0; rn integer; created_case boolean; fingerprint text;
begin
 -- Same lock order as the resolver: file, then company job. Source revisions,
 -- primary changes and retries cannot race an append-only case registration.
 perform pg_advisory_xact_lock(hashtextextended(p_file_id::text,0));
 select sf.*,b.business_date,b.company batch_company,o.rows stored_rows,
 lb.outcome,lb.parsed_rows into f from public.source_files sf
 join public.mail_batches b on b.id=sf.batch_id
 join public.source_file_ocr o on o.source_file_id=sf.id
 join public.late_bbl_resolution_batches lb on lb.source_file_id=sf.id
 where sf.id=p_file_id for update of sf;
 if not found then raise exception 'BBL stored evidence not ready';end if;
 if upper(coalesce(nullif(f.company,''),f.batch_company)) not in('AT4','SK8')
 or f.kind<>'stm_pdf' or not(upper(f.file_name) like '%BBL%' or f.file_name like '%ธนาคารกรุงเทพ%')
 or f.parsed is distinct from true or f.parse_error is not null
 or f.outcome not in('completed','review')
 or jsonb_typeof(f.stored_rows)<>'array' or jsonb_array_length(f.stored_rows)=0
 or jsonb_array_length(f.stored_rows) is distinct from f.row_count
 or f.parsed_rows is distinct from f.row_count then raise exception 'BBL source is incomplete';end if;
 fingerprint:=public.late_bbl_review_fingerprint(p_file_id);
 if fingerprint is null then raise exception 'BBL stored fingerprint missing';end if;
 select * into j from public.daily_recon_jobs
 where company=upper(coalesce(nullif(f.company,''),f.batch_company))
 and business_date=f.business_date and not is_archived for update;
 if not found or j.status not in('completed','needs_review') or coalesce(j.error_count,0)<>0
 or j.rerun_requested_at is not null or j.last_run_id is null
 or public.audit_source_scope_managed(j.company,j.business_date)
 or exists(select 1 from public.audit_run_holds h where h.company=j.company and h.business_date=j.business_date and h.paused)
 or exists(select 1 from public.account_recheck_jobs q where q.company=j.company and q.business_date=j.business_date and q.status in('queued','running'))
 then return jsonb_build_object('outcome','deferred','created',0,'reused',0);end if;
 if not exists(select 1 from public.recon_runs rr where rr.id=j.last_run_id and rr.company=j.company and rr.business_date=j.business_date)
 or exists(select 1 from public.recon_runs rr where rr.id=j.last_run_id and p_file_id=any(rr.file_ids))
 then return jsonb_build_object('outcome','primary_source','created',0,'reused',0);end if;
 if exists(select 1 from (select * from public.audit_source_revisions ar where ar.source_file_id=p_file_id order by revision desc limit 1) v
 where coalesce(v.excluded,false) or coalesce(v.replacement_file_id,p_file_id)<>p_file_id
 or coalesce(v.kind,f.kind)<>f.kind or coalesce(v.company,f.company,f.batch_company)<>coalesce(f.company,f.batch_company)
 or coalesce(v.business_date,f.business_date)<>f.business_date) then raise exception 'BBL source revision changed';end if;
 -- Serialize duplicate-content registration across files for this company/day.
 perform pg_advisory_xact_lock(hashtextextended('late-bbl-review|'||j.company||'|'||j.business_date::text,0));
 for r in select value from jsonb_array_elements(f.stored_rows) loop
  if r->>'bank' is distinct from 'BBL' or r->>'noTime' is distinct from 'true'
  or r->>'date' is distinct from j.business_date::text or coalesce(r->>'company',j.company)<>j.company
  or coalesce(r->>'account','')!~'^[0-9]{9,15}$' or coalesce(r->>'direction','') not in('deposit','withdraw')
  or coalesce(r->>'rowNo','')!~'^[1-9][0-9]*$' or coalesce(r->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$'
  or (r->>'amount')::numeric<=0 or nullif(trim(r->>'raw'),'') is null
  then raise exception 'Invalid BBL review source row';end if;
  rn:=(r->>'rowNo')::integer;created_case:=false;
  if (select count(*) from jsonb_array_elements(f.stored_rows) x where x->>'rowNo'=r->>'rowNo')<>1 then raise exception 'Repeated BBL source row identity';end if;
  if coalesce(r->>'isBankCharge','false')='true' then continue;end if;
  if exists(select 1 from public.late_bbl_resolution_items i join public.source_files lf on lf.id=i.source_file_id
   join public.mail_batches mb on mb.id=lf.batch_id where public.late_bbl_review_fingerprint(lf.id)=fingerprint
   and upper(coalesce(nullif(lf.company,''),mb.company))=j.company and mb.business_date=j.business_date
   and i.source_row=rn and i.evidence=r) then continue;end if;
  select * into prior from public.late_bbl_review_items i
  where (i.source_file_id=p_file_id and i.source_row=rn)
  or (i.company=j.company and i.business_date=j.business_date and i.checksum=fingerprint and i.source_row=rn);
  if found then
   if prior.evidence is distinct from r or prior.checksum is distinct from fingerprint then raise exception 'Registered BBL evidence changed';end if;
   -- A closed case remains closed; retries reuse its ledger without updates.
   reused:=reused+1;continue;
  end if;
  select array_agg(e.id order by e.id) into candidates from public.exceptions e
  where e.company=j.company and e.business_date=j.business_date
  and e.customer_details#>>'{source_rows,stm,fileId}'=p_file_id::text
  and e.customer_details#>>'{source_rows,stm,row}'=rn::text;
  if coalesce(cardinality(candidates),0)>1 then raise exception 'Several cases reference this BBL source row';end if;
  if coalesce(cardinality(candidates),0)=1 then
   eid:=candidates[1];
   if not exists(select 1 from public.exceptions e where e.id=eid and e.ex_type='missing_bo'
    and e.account=r->>'account' and e.direction=case r->>'direction' when 'deposit' then 'ฝาก' else 'ถอน' end
    and e.bank_amount=(r->>'amount')::numeric and e.system_amount is null
    and e.stm_raw=r->>'raw' and e.superseded_by_exception_id is null
    and (e.customer_details#>'{source_rows,bo}' is null or e.customer_details#>'{source_rows,bo}'='null'::jsonb))
   then raise exception 'Existing BBL source case conflicts; do not duplicate';end if;
   reused:=reused+1;
  else
   eid:=gen_random_uuid();
   s:=jsonb_build_object('stm',jsonb_build_object('fileId',p_file_id,'row',rn,'date',j.business_date,'noTime',true),'bo',null);
   insert into public.exceptions(id,run_id,code,company,business_date,account,bank,direction,status,ex_type,type_name,
    severity,currency,bank_amount,system_amount,amount_diff,risk_amount,stm_date,stm_time,stm_raw,
    cause,detail,customer_details,auto_closed,late_bbl_source_file_id,lifecycle_key)
   values(eid,j.last_run_id,'BBL-REVIEW-'||substr(md5(j.company||'|'||j.business_date||'|'||fingerprint||'|'||rn),1,16),
    j.company,j.business_date,r->>'account','BBL',case r->>'direction' when 'deposit' then 'ฝาก' else 'ถอน' end,
    'open','missing_bo','STM ไม่มีคู่ BO ที่ยืนยัน','high','THB',(r->>'amount')::numeric,null,0,(r->>'amount')::numeric,
    j.business_date,null,r->>'raw','BBL เข้าภายหลัง ยังไม่มีคู่ BO ที่ยืนยัน ต้องตรวจแถวต้นฉบับ',
    'เคสตรวจจาก STM เท่านั้น ไม่ใช่การจับคู่หรือปิดเคสอัตโนมัติ',
    jsonb_build_object('stm',jsonb_build_object('bank','BBL','reference',coalesce(r->>'ref',''),'name',coalesce(r->>'custName','')),
     'bo',null,'source_rows',s,'late_bbl_review',true,'late_bbl_source_fingerprint',fingerprint),false,p_file_id,
    md5('late-bbl-review|'||j.company||'|'||j.business_date||'|'||fingerprint||'|'||rn));
   n:=n+1;created_case:=true;
  end if;
  insert into public.late_bbl_review_items(source_file_id,source_row,exception_id,company,business_date,checksum,evidence)
   values(p_file_id,rn,eid,j.company,j.business_date,fingerprint,r);
  insert into public.audit_log(actor,action,entity,target,detail,meta)
   values('late-bbl-review','late_bbl_review_registered','exception',eid::text,'Registered source-linked review; no matching or case closure',
    jsonb_build_object('source_file_id',p_file_id,'source_row',rn,'case_created',created_case));
 end loop;
 return jsonb_build_object('outcome','registered','created',n,'reused',reused);
end $review$;
revoke all on function public.materialize_late_bbl_review_cases(uuid) from public,anon,authenticated;
grant execute on function public.materialize_late_bbl_review_cases(uuid) to service_role;

-- Keep deferred registrations in the existing queue until each occurrence
-- has either a resolution ledger or a review ledger. Reads never register it.
create or replace function public.late_bbl_review_registration_pending(p_file_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $pending$
 select exists(select 1 from public.source_files f join public.mail_batches b on b.id=f.batch_id
 join public.source_file_ocr o on o.source_file_id=f.id,
 lateral jsonb_array_elements(case when jsonb_typeof(o.rows)='array' then o.rows else '[]'::jsonb end) r
 where f.id=p_file_id and upper(coalesce(nullif(f.company,''),b.company)) in('AT4','SK8')
 and f.parsed and f.parse_error is null and f.row_count=jsonb_array_length(o.rows)
 and coalesce(r->>'isBankCharge','false')<>'true'
 and not exists(select 1 from public.late_bbl_review_items v where v.company=upper(coalesce(nullif(f.company,''),b.company))
  and v.business_date=b.business_date and v.checksum=public.late_bbl_review_fingerprint(f.id) and v.source_row::text=r->>'rowNo')
 and not exists(select 1 from public.late_bbl_resolution_items i join public.source_files lf on lf.id=i.source_file_id
  join public.mail_batches mb on mb.id=lf.batch_id where public.late_bbl_review_fingerprint(lf.id)=public.late_bbl_review_fingerprint(f.id)
  and upper(coalesce(nullif(lf.company,''),mb.company))=upper(coalesce(nullif(f.company,''),b.company))
  and mb.business_date=b.business_date and i.source_row::text=r->>'rowNo' and i.evidence=r))
$pending$;
revoke all on function public.late_bbl_review_registration_pending(uuid) from public,anon,authenticated;
grant execute on function public.late_bbl_review_registration_pending(uuid) to service_role;

do $queue$
declare d text;a text;
begin
 d:=pg_get_functiondef('public.pending_late_bbl_files(integer)'::regprocedure);
 if position('late_bbl_review_registration_pending' in d)=0 then
  a:='(x.source_file_id is null or x.outcome=''error'' or (x.outcome=''review'' and x.matcher_version<>''ordered-v2''))';
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'BBL pending registration hook drift';end if;
  execute replace(d,a,'(x.source_file_id is null or x.outcome=''error'' or (x.outcome=''review'' and x.matcher_version<>''ordered-v2'') or (x.outcome in(''completed'',''review'') and public.late_bbl_review_registration_pending(f.id)))');
 end if;
end $queue$;

-- The shared resolver is used by automatic processing and explicit retries.
-- Both initial completion and idempotent calls register only unpaired rows.
do $hook$
declare d text; a text;
begin
 d:=pg_get_functiondef('public.apply_late_bbl_case_resolution(uuid,jsonb,text)'::regprocedure);
 if position('-- late_bbl_protected_candidate_v1' in d)=0 then
  a:='if candidate_count<>1 or reciprocal_count<>1 then';
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'BBL protected candidate hook drift';end if;
  d:=replace(d,a,$guard$-- late_bbl_protected_candidate_v1: closed/protected BO must not make a sibling appear unique.
 if candidate_count<>1 or reciprocal_count<>1 or (
 upper(coalesce(nullif(f.company,''),b.company)) in('AT4','SK8') and exists(
 select 1 from public.exceptions protected
 where protected.company=upper(coalesce(nullif(f.company,''),b.company))
 and protected.business_date=row_date and protected.ex_type in('missing_stm','cross_day')
 and protected.superseded_by_exception_id is null and public.late_bbl_case_is_current(protected.id)
 and regexp_replace(coalesce(protected.account,''),'[^0-9]','','g')=normalized_account
 and upper(coalesce(protected.bank,'BBL')) in('BBL','ธนาคารกรุงเทพ')
 and protected.direction=case normalized_direction when 'deposit' then 'ฝาก' else 'ถอน' end
 and protected.system_amount=row_amount and protected.id is distinct from candidate_id)) then$guard$);
  execute d;
 end if;
 if position('-- late_bbl_review_registration_v1' in d)=0 then
  a:='return to_jsonb(existing)||jsonb_build_object(''idempotent'',true);end if;';
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'BBL idempotency hook drift';end if;
  d:=replace(d,a,'-- late_bbl_review_registration_v1'||E'\n perform public.materialize_late_bbl_review_cases(p_file_id); '||a);
  a:='return to_jsonb(existing)||jsonb_build_object(''idempotent'',false);';
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'BBL completion hook drift';end if;
  execute replace(d,a,'perform public.materialize_late_bbl_review_cases(p_file_id); '||a);
 end if;
end $hook$;

-- Extend the existing authenticated read with stored review cases. Do not
-- create cases during a read, alter primary membership or broaden read roles.
do $read$
declare d text; a text;
begin
 d:=pg_get_functiondef('public.read_late_bbl_statement_evidence(text,date,uuid,uuid)'::regprocedure);
 if position('late_bbl_reviews_read_v1' in d)>0 and position('ri.checksum=vf.checksum' in d)>0 then
  if (length(d)-length(replace(d,'ri.checksum=vf.checksum','')))<>length('ri.checksum=vf.checksum') then raise exception 'BBL fingerprint read hook drift';end if;
  d:=replace(d,'ri.checksum=vf.checksum','ri.checksum=public.late_bbl_review_fingerprint(vf.id)');execute d;
 end if;
 if position('late_bbl_reviews_read_v1' in d)=0 then
  a:='''issues'',coalesce((select jsonb_agg';
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'BBL read hook drift';end if;
  execute replace(d,a,$part$-- late_bbl_reviews_read_v1
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('source_file_id',ri.source_file_id,'source_row',ri.source_row,'exception',to_jsonb(e)) order by ri.source_file_id,ri.source_row)
   from public.late_bbl_review_items ri join valid vf on vf.id=ri.source_file_id
   join public.exceptions e on e.id=ri.exception_id
   where e.company=p_company and e.business_date=p_date and e.run_id=p_run_id and e.superseded_by_exception_id is null
   and ri.checksum=public.late_bbl_review_fingerprint(vf.id) and vf.rows @> jsonb_build_array(ri.evidence)
   and e.ex_type='missing_bo' and e.system_amount is null
   and e.bank_amount=(ri.evidence->>'amount')::numeric
   and e.stm_raw=ri.evidence->>'raw'),'[]'),
  'issues',coalesce((select jsonb_agg$part$);
 end if;
end $read$;
notify pgrst,'reload schema';
commit;
