-- Shared manual/automatic source receipts and accepted-primary authority.
-- Definitions only. No historical report, case, closure or result is rewritten.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create or replace function public.persist_account_recheck_success_receipts(p_id uuid)
returns public.account_recheck_jobs language plpgsql security definer
set search_path=public,pg_temp as $$
declare q public.account_recheck_jobs; receipts jsonb; receipt jsonb; physical uuid;
 expected_ids jsonb; received_ids jsonb; n integer:=0;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Worker only';end if;
 select * into strict q from public.account_recheck_jobs where id=p_id for update;
 if q.status<>'ready' or q.result->>'quality' is distinct from 'passed' then
  raise exception 'Successful current recheck required';
 end if;
 perform 1 from public.source_files f join storage.objects o
  on o.bucket_id='audit-files' and o.name=f.storage_path
 where f.id in (select coalesce(s->>'physical_source_file_id',s->>'id')::uuid
  from jsonb_array_elements(q.snapshot->'effective_files') s
  where (s->>'id')::uuid=any(q.selected_file_ids))
 for update of f for share of o;
 if (public.account_recheck_snapshot(q.company,q.business_date)||jsonb_build_object(
  'effective_files',public.effective_audit_source_files(q.company,q.business_date))) is distinct from q.snapshot then
  raise exception 'Recheck sources or cases changed before parse receipt';
 end if;
 receipts:=q.result->'source_files';
 if jsonb_typeof(receipts) is distinct from 'array' or jsonb_array_length(receipts)=0 then
  raise exception 'Missing manual parse receipts';
 end if;
 select jsonb_agg(distinct coalesce(f->>'physical_source_file_id',f->>'id')
  order by coalesce(f->>'physical_source_file_id',f->>'id')) into expected_ids
 from jsonb_array_elements(q.snapshot->'effective_files') f
 where (f->>'id')::uuid=any(q.selected_file_ids) and not coalesce((f->>'excluded')::boolean,false);
 select jsonb_agg(f->>'id' order by f->>'id') into received_ids from jsonb_array_elements(receipts) f;
 if expected_ids is distinct from received_ids then raise exception 'Manual receipt scope differs from selected physical files';end if;
 for receipt in select value from jsonb_array_elements(receipts) loop
  if receipt->>'parsed' is distinct from 'true' or nullif(trim(receipt->>'parse_error'),'') is not null
   or coalesce(receipt->>'row_count','')!~'^[0-9]{1,9}$'
   or nullif(trim(receipt->>'parser_version'),'') is null then
   raise exception 'Invalid successful manual parse receipt';
  end if;
  physical:=(receipt->>'id')::uuid;
  perform 1 from public.source_files f join storage.objects o
   on o.bucket_id='audit-files' and o.name=f.storage_path where f.id=physical;
  if not found then raise exception 'Manual receipt stored file is missing';end if;
  update public.source_files f set parsed=true,parsed_at=now(),parse_error=null,
   row_count=(receipt->>'row_count')::integer
  where f.id=physical and (f.parsed is distinct from true or f.parse_error is not null
   or f.row_count is distinct from (receipt->>'row_count')::integer);
  if found then n:=n+1;end if;
 end loop;
 -- Only parser housekeeping changed under the same daily-job lock. Preserve
 -- the original stale-data gate, then bind the ready result to these receipts.
 update public.account_recheck_jobs set snapshot=public.account_recheck_snapshot(q.company,q.business_date)
  ||jsonb_build_object('effective_files',public.effective_audit_source_files(q.company,q.business_date))
 where id=q.id returning * into q;
 insert into public.audit_log(actor,action,entity,target,company,detail,meta)
 values('account-recheck-worker','account_recheck_parse_succeeded','account_recheck_jobs',q.id::text,q.company,
  'บันทึกใบอ่านไฟล์รันมือสำเร็จ ไม่ยืนยันผลหรือเปลี่ยนเคส',
  jsonb_build_object('business_date',q.business_date,'execution_id',q.worker_execution_id,
   'receipt_count',jsonb_array_length(receipts),'source_files_updated',n,'cases_changed',0));
 return q;
end $$;
revoke all on function public.persist_account_recheck_success_receipts(uuid) from public,anon,authenticated;
grant execute on function public.persist_account_recheck_success_receipts(uuid) to service_role;

do $patch$
declare d text; needle text; replacement text;
begin
 d:=pg_get_functiondef('public.finish_account_recheck_compact(uuid,integer,jsonb,text)'::regprocedure);
 if position('-- manual-success-receipts-v1' in d)=0 then
  needle:='q:=public.finish_account_recheck(p_id,p_revision,p_result,p_error);';
  replacement:=$new$-- manual-success-receipts-v1: serialize against the automatic claim first.
 select * into strict q from public.account_recheck_jobs where id=p_id;
 perform 1 from public.daily_recon_jobs where company=q.company and business_date=q.business_date
  and not is_archived for update;
 q:=public.finish_account_recheck(p_id,p_revision,p_result,p_error);
 if p_error is null and q.status='ready' then
  q:=public.persist_account_recheck_success_receipts(q.id);
 end if;$new$;
  if (length(d)-length(replace(d,needle,'')))/length(needle)<>1 then raise exception 'Unreviewed manual finalizer';end if;
  execute replace(d,needle,replacement);
 end if;
 d:=pg_get_functiondef('public.claim_daily_recon_jobs(text,integer)'::regprocedure);
 needle:='where not j.is_archived and j.status=''queued'' and j.attempt_count<3';
 replacement:=needle||E'\n and not public.worker_primary_scope_protected(j.company,j.business_date) -- accepted-primary-claim-v1';
 if position('-- accepted-primary-claim-v1' in d)=0 then
  if (length(d)-length(replace(d,needle,'')))/length(needle)<>1 then raise exception 'Unreviewed automatic claim';end if;
  execute replace(d,needle,replacement);
 end if;
end $patch$;

create or replace function public.guard_confirmed_manual_primary_job()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.manual_primary_results; intact boolean;
begin
 select p.* into v from public.manual_primary_results p
 where p.company=old.company and p.business_date=old.business_date
 order by p.accepted_at desc,p.id desc limit 1;
 if v.id is null or old.last_run_id is distinct from v.base_run_id
  or not exists(select 1 from public.manual_primary_case_sets b where b.primary_id=v.id)
  or not exists(select 1 from public.account_recheck_jobs q where q.id=v.recheck_id
   and q.status='confirmed' and q.account='ALL' and q.direction='all'
   and public.manual_primary_report_projection(q.result)=v.report and v.report->>'quality'='passed') then return new;end if;
 if new.last_run_id is distinct from old.last_run_id then
  raise exception 'Confirmed manual primary must be reviewed through account recheck; automatic head replacement blocked';
 end if;
 if new.status in ('ready','queued','running') then
  intact:=public.manual_primary_sources_intact(v.source_stamp,public.effective_audit_source_files(v.company,v.business_date));
  new.status:=case when intact then 'completed' else 'needs_review' end;
  new.claimed_at:=null;new.claimed_by:=null;new.rerun_requested_at:=null;
  if intact then new.completed_at:=coalesce(old.completed_at,v.accepted_at);
  else new.last_error:='ไฟล์ผลหลักรันมือเปลี่ยน ต้องทบทวนก่อนใช้ผลใหม่';end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_confirmed_manual_primary_job() from public,anon,authenticated;
drop trigger if exists z_guard_confirmed_manual_primary_job on public.daily_recon_jobs;
create trigger z_guard_confirmed_manual_primary_job before update of status,last_run_id,rerun_requested_at
 on public.daily_recon_jobs for each row execute function public.guard_confirmed_manual_primary_job();
notify pgrst,'reload schema';
commit;
