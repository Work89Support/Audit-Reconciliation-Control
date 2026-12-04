-- Read-only supplementary statement evidence; never rewrites the accepted run.
begin;
create or replace function public.read_late_bbl_statement_evidence(
 p_company text,p_date date,p_run_id uuid,p_primary_id uuid default null)
returns jsonb language plpgsql stable security definer
set search_path=public,pg_temp as $function$
declare
 j public.daily_recon_jobs; m public.manual_primary_results;
 selected_ids uuid[]; result jsonb;
begin
 if auth.uid() is null or not coalesce(public.current_user_active(),false)
 or coalesce(public.current_app_role(),'') not in('monitor','lead','admin')
 or not coalesce(public.has_company_access(p_company),false) then
  raise exception 'ไม่มีสิทธิ์อ่านหลักฐานบริษัท' using errcode='42501';
 end if;
 if p_date is null or nullif(trim(p_company),'') is null then
  raise exception 'Company and business date are required';
 end if;
 select * into j from public.daily_recon_jobs
 where company=p_company and business_date=p_date and not is_archived;
 select * into m from public.manual_primary_results
 where company=p_company and business_date=p_date
 order by accepted_at desc,id desc limit 1;
 if p_primary_id is not null then
  if m.id is distinct from p_primary_id or m.base_run_id is distinct from p_run_id
  or j.last_run_id is distinct from m.base_run_id then
   raise exception 'Primary report changed; reload the report' using errcode='40001';
  end if;
  select coalesce(array_agg((coalesce(x->'file'->>'id',x->>'id'))::uuid),'{}'::uuid[])
  into selected_ids from jsonb_array_elements(coalesce(m.report->'source_files','[]')) x;
 else
  if p_run_id is null or j.last_run_id is distinct from p_run_id
  or (m.id is not null and not (j.last_run_id is distinct from m.base_run_id
    and j.status='completed' and coalesce(j.error_count,0)=0)) then
   raise exception 'Primary report changed; reload the report' using errcode='40001';
  end if;
  select file_ids into selected_ids from public.recon_runs
  where id=p_run_id and company=p_company and business_date=p_date;
  if not found then raise exception 'Primary run not found';end if;
 end if;
 with candidates as materialized (
  select f.id,coalesce(v.effective_name,f.file_name) file_name,f.checksum,
   f.parsed,f.parse_error,f.row_count,f.storage_path,f.mime_type,f.size_bytes,o.rows,lb.outcome,lb.parsed_rows,
   lb.ambiguous_rows,lb.reason,lb.processed_at
  from public.source_files f join public.mail_batches b on b.id=f.batch_id
  left join public.source_file_ocr o on o.source_file_id=f.id
  left join public.late_bbl_resolution_batches lb on lb.source_file_id=f.id
   and lb.company=p_company and lb.business_date=p_date
  left join lateral(select * from public.audit_source_revisions ar
   where ar.source_file_id=f.id order by ar.revision desc limit 1) v on true
  where upper(coalesce(v.company,nullif(f.company,''),b.company))=p_company
   and coalesce(v.business_date,b.business_date)=p_date
   and coalesce(v.kind,f.kind)='stm_pdf' and not coalesce(v.excluded,false)
   and coalesce(v.replacement_file_id,f.id)=f.id
   and (upper(f.file_name) like '%BBL%' or f.file_name like '%ธนาคารกรุงเทพ%')
   and not f.id=any(coalesce(selected_ids,'{}'::uuid[]))
 ), valid as materialized (
  select * from candidates where parsed and parse_error is null
   and outcome in('completed','review') and jsonb_typeof(rows)='array'
   and jsonb_array_length(rows)=row_count and parsed_rows=row_count
 ), links as (
  select i.source_file_id,i.source_row,i.exception_id,i.amount,i.account,i.direction,i.evidence
  from public.late_bbl_resolution_items i join valid f on f.id=i.source_file_id
  join public.exceptions e on e.id=i.exception_id
  where e.company=p_company and e.business_date=p_date
   and e.status='closed' and e.superseded_by_exception_id is null
   and e.closure_rule='late-bbl-exact-open-case-v1'
   and e.late_bbl_source_file_id=i.source_file_id
   and f.rows @> jsonb_build_array(i.evidence)
   and case when p_primary_id is null then e.run_id=p_run_id
    else exists(select 1 from public.manual_primary_case_items ci
     where ci.primary_id=p_primary_id and ci.exception_id=e.id) end
 )
 select jsonb_build_object('company',p_company,'business_date',p_date,
  'run_id',p_run_id,'primary_id',p_primary_id,'read_only',true,
  'files',coalesce((select jsonb_agg(jsonb_build_object('id',id,'file_name',file_name,
   'company',p_company,'business_date',p_date,'checksum',checksum,'row_count',row_count,
   'kind','stm_pdf','parsed',true,'parse_error',null,'storage_path',storage_path,'mime_type',mime_type,'size_bytes',size_bytes,
   'outcome',outcome,'ambiguous_rows',ambiguous_rows,'processed_at',processed_at,'rows',rows)
   order by file_name,id) from valid),'[]'),
  'items',coalesce((select jsonb_agg(to_jsonb(l) order by source_file_id,source_row) from links l),'[]'),
  'issues',coalesce((select jsonb_agg(jsonb_build_object('file_id',c.id,'file_name',c.file_name,
   'reason',coalesce(c.parse_error,c.reason,'BBL ยังอ่านหรือบันทึกหลักฐานไม่ครบ')))
   from candidates c where not exists(select 1 from valid f where f.id=c.id)),'[]')) into result;
 return result;
end $function$;
revoke all on function public.read_late_bbl_statement_evidence(text,date,uuid,uuid) from public,anon;
grant execute on function public.read_late_bbl_statement_evidence(text,date,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
