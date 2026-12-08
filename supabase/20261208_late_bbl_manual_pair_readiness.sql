-- Permit an explicit manual pair only for an intact registered late-BBL row.
-- Existing role, amount, direction, case-state and approval guards stay in place.
-- No run, source, case, or historical approval is rewritten by this migration.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
create or replace function public.manual_pair_late_bbl_source_ready(p_case uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $late$
 select exists(
 select 1 from public.exceptions e
 join public.late_bbl_review_items v on v.exception_id=e.id
 join public.source_files f on f.id=v.source_file_id
 join public.mail_batches b on b.id=f.batch_id
 join public.source_file_ocr o on o.source_file_id=f.id
 join public.late_bbl_resolution_batches lb on lb.source_file_id=f.id
 join storage.objects stored on stored.bucket_id='audit-files' and stored.name=f.storage_path
 join public.daily_recon_jobs j on j.company=e.company and j.business_date=e.business_date and not j.is_archived
 join public.recon_runs r on r.id=j.last_run_id and r.company=e.company and r.business_date=e.business_date
 left join lateral(select * from public.audit_source_revisions ar where ar.source_file_id=f.id order by revision desc limit 1) rev on true
 where e.id=p_case and public.has_company_access(e.company)
 and e.company in('AT4','SK8')
 and ((e.status='open' and e.manual_pair_id is null)
  or (e.status='pair_pending' and exists(select 1 from public.manual_case_pairs pending_pair
   where pending_pair.id=e.manual_pair_id and pending_pair.stm_case_id=e.id and pending_pair.status='pending')))
 and e.superseded_by_exception_id is null and e.ex_type='missing_bo'
 and e.run_id=j.last_run_id and j.status in('completed','needs_review') and coalesce(j.error_count,0)=0
 and j.rerun_requested_at is null and not public.audit_source_scope_managed(e.company,e.business_date)
 and not exists(select 1 from public.audit_run_holds h where h.company=e.company and h.business_date=e.business_date and h.paused)
 and not exists(select 1 from public.account_recheck_jobs q where q.company=e.company and q.business_date=e.business_date and q.status in('queued','running'))
 and e.currency='THB' and e.system_amount is null
 and e.late_bbl_source_file_id=f.id and e.customer_details#>>'{source_rows,stm,fileId}'=f.id::text
 and e.customer_details#>>'{source_rows,stm,row}'=v.source_row::text
 and v.company=e.company and v.business_date=e.business_date and b.business_date=e.business_date
 and upper(coalesce(nullif(f.company,''),b.company))=e.company
 and f.kind='stm_pdf' and (upper(f.file_name) like '%BBL%' or f.file_name like '%ธนาคารกรุงเทพ%')
 and f.parsed is true and f.parse_error is null
 and coalesce(rev.excluded,false)=false and coalesce(rev.replacement_file_id,f.id)=f.id
 and coalesce(rev.kind,f.kind)=f.kind and coalesce(rev.company,f.company,b.company)=e.company
 and coalesce(rev.business_date,b.business_date)=e.business_date
 and lb.company=e.company and lb.business_date=e.business_date and lb.outcome in('completed','review')
 and jsonb_typeof(o.rows)='array' and jsonb_array_length(o.rows)=f.row_count and lb.parsed_rows=f.row_count
 and v.checksum=public.late_bbl_review_fingerprint(f.id)
 and e.customer_details->>'late_bbl_source_fingerprint'=v.checksum
 and o.rows @> jsonb_build_array(v.evidence)
 and (select count(*) from jsonb_array_elements(o.rows) x where x->>'rowNo'=v.source_row::text)=1
 and v.evidence->>'bank'='BBL' and v.evidence->>'noTime'='true'
 and v.evidence->>'date'=e.business_date::text and v.evidence->>'rowNo'=v.source_row::text
 and coalesce(v.evidence->>'company',e.company)=e.company
 and coalesce(v.evidence->>'isBankCharge','false')<>'true'
 and v.evidence->>'account'=e.account
 and e.direction=case v.evidence->>'direction' when 'deposit' then 'ฝาก' when 'withdraw' then 'ถอน' end
 and e.bank_amount=case when v.evidence->>'amount'~'^[0-9]+([.][0-9]{1,2})?$' then (v.evidence->>'amount')::numeric end
 and e.bank_amount>0 and e.stm_raw=v.evidence->>'raw' and nullif(trim(e.stm_raw),'') is not null
 and not exists(select 1 from public.late_bbl_resolution_items i where i.source_file_id=f.id and i.source_row=v.source_row)
 )
$late$;
revoke all on function public.manual_pair_late_bbl_source_ready(uuid) from public,anon,authenticated;

do $patch$
declare d text;anchor text;
begin
 d:=pg_get_functiondef('public.manual_pair_scoped_source_ready(uuid,text)'::regprocedure);
 if position('-- late_bbl_manual_pair_source_v1' in d)=0 then
  anchor:=' if not exists(select 1 from public.source_files f join storage.objects o';
  if (length(d)-length(replace(d,anchor,'')))<>length(anchor) then raise exception 'Manual-pair source hook drift';end if;
  execute replace(d,anchor,$hook$ -- late_bbl_manual_pair_source_v1: exact registered evidence; no automatic matching.
 if p_side='STM' and public.manual_pair_late_bbl_source_ready(p_case) then return true;end if;
$hook$||anchor);
 end if;
end $patch$;
notify pgrst,'reload schema';
commit;
