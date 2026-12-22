-- Explicit, authenticated recovery of an accepted result displaced by an
-- automatic replay of the same/older source set. Never reconciles or closes.
begin;
set local lock_timeout='5s';set local statement_timeout='30s';
create or replace function public.manual_primary_head_recovery_preview(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v public.manual_primary_results; q public.account_recheck_jobs; j public.daily_recon_jobs;
 r public.recon_runs; b public.manual_primary_case_sets; files jsonb; stamp jsonb;
 problems text[]:='{}'; ids jsonb; receipts jsonb; token text;
begin
 select * into strict v from public.manual_primary_results where id=p_id;
 if not coalesce(public.current_user_active(),false) or not coalesce(public.has_company_access(v.company),false)
  or coalesce(public.current_app_role(),'') not in ('lead','admin')
  or (public.current_app_role()='lead' and not exists(select 1 from public.user_company_access where user_id=auth.uid() and upper(company)=upper(v.company))) then
  raise exception 'เฉพาะหัวหน้า/ผู้ดูแลบริษัทที่มีสิทธิ์เดิม';
 end if;
 select * into j from public.daily_recon_jobs where company=v.company and business_date=v.business_date and not is_archived;
 select * into q from public.account_recheck_jobs where id=v.recheck_id;
 select * into b from public.manual_primary_case_sets where primary_id=v.id;
 files:=public.effective_audit_source_files(v.company,v.business_date);
 stamp:=public.manual_primary_sources(files);
 if v.id is distinct from (select id from public.manual_primary_results where company=v.company and business_date=v.business_date order by accepted_at desc,id desc limit 1)
  or b.primary_id is null or q.status is distinct from 'confirmed' or q.account is distinct from 'ALL' or q.direction is distinct from 'all'
  or public.manual_primary_report_projection(q.result) is distinct from v.report or v.report->>'quality' is distinct from 'passed'
  then problems:=array_append(problems,'ต้องเป็นผลหลักและชุดเคสล่าสุดที่ยืนยันแล้ว');end if;
 if j.id is null or j.status='running' or j.claimed_at is not null or j.claimed_by is not null
  or exists(select 1 from public.account_recheck_jobs a where a.company=v.company and a.business_date=v.business_date and a.status in ('queued','running'))
  then problems:=array_append(problems,'มีงานกำลังรันหรือยังไม่เสร็จ');end if;
 if stamp is distinct from v.source_stamp or jsonb_array_length(stamp)=0 then problems:=array_append(problems,'ไฟล์ต้นทางของผลเดิมเปลี่ยนหรือมีไฟล์เพิ่ม ต้องทบทวนก่อน');end if;
 if not exists(select 1 from public.recon_runs where id=v.base_run_id and company=v.company and business_date=v.business_date)
  then problems:=array_append(problems,'ไม่พบรอบฐานของผลหลักเดิม');end if;
 if j.last_run_id is distinct from v.base_run_id then
  select * into r from public.recon_runs where id=j.last_run_id and company=v.company and business_date=v.business_date;
  if r.id is null or r.created_at<v.accepted_at or cardinality(r.file_ids)=0 or r.file_ids is null
   or r.summary->>'source_parser_completion' is distinct from 'true'
   or exists(select 1 from unnest(r.file_ids) source_id where not exists(select 1 from jsonb_array_elements(v.source_stamp) f where f->>'physical'=source_id::text))
   then problems:=array_append(problems,'รอบปัจจุบันไม่ใช่ออโต้ที่ใช้ไฟล์ชุดเดิม ห้ามคืนผลโดยอัตโนมัติ');end if;
 end if;
 receipts:=v.report->'source_files';
 select jsonb_agg(distinct f->>'physical' order by f->>'physical') into ids from jsonb_array_elements(v.source_stamp) f;
 if jsonb_typeof(receipts) is distinct from 'array' then receipts:='[]';end if;
 if ids is distinct from (select jsonb_agg(f->>'id' order by f->>'id') from jsonb_array_elements(receipts) f)
  or exists(select 1 from jsonb_array_elements(receipts) f where f->>'parsed' is distinct from 'true'
   or nullif(trim(f->>'parse_error'),'') is not null or coalesce(f->>'row_count','')!~'^[0-9]{1,9}$'
   or nullif(trim(f->>'parser_version'),'') is null)
  then problems:=array_append(problems,'ใบอ่านไฟล์ของผลเดิมไม่ครบหรือไม่ผ่าน');end if;
 if exists(select 1 from jsonb_array_elements(v.source_stamp) f where not exists(
  select 1 from public.source_files s join storage.objects o on o.bucket_id='audit-files' and o.name=s.storage_path where s.id::text=f->>'physical'))
  then problems:=array_append(problems,'ไม่พบไฟล์จริงของผลเดิม');end if;
 if b.case_count is distinct from (select count(*)::integer from public.manual_primary_case_items where primary_id=v.id)
  then problems:=array_append(problems,'ชุดเคสเดิมไม่ครบ');end if;
 token:=md5(jsonb_build_object('primary',v.id,'report',v.report,'stamp',stamp,'head',j.last_run_id,'job_updated',j.updated_at,'case_count',b.case_count)::text);
 return jsonb_build_object('primary_id',v.id,'company',v.company,'date',v.business_date,'allowed',cardinality(problems)=0,
  'problems',to_jsonb(problems),'token',token,'matched',v.report->'matched','case_count',b.case_count,
  'file_count',jsonb_array_length(stamp),'already_current',j.last_run_id is not distinct from v.base_run_id);
end $$;

create or replace function public.restore_confirmed_manual_primary_head(p_id uuid,p_token text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp set statement_timeout='120s' as $$
declare v public.manual_primary_results; j public.daily_recon_jobs; p jsonb; receipt jsonb;
 cases_before text; runs_before text; primary_before text; n integer:=0;
begin
 select * into strict v from public.manual_primary_results where id=p_id;
 -- Permission checks execute before any lock or mutation.
 p:=public.manual_primary_head_recovery_preview(p_id);
 select * into strict j from public.daily_recon_jobs where company=v.company and business_date=v.business_date and not is_archived for update;
 perform 1 from public.account_recheck_jobs where id=v.recheck_id for update;
 perform 1 from public.manual_primary_results where id=v.id for update;
 perform 1 from public.source_files s join storage.objects o on o.bucket_id='audit-files' and o.name=s.storage_path
 where s.id::text in(select f->>'physical' from jsonb_array_elements(v.source_stamp) f) for update of s for share of o;
 p:=public.manual_primary_head_recovery_preview(p_id);
 if p->>'allowed' is distinct from 'true' then raise exception 'ยังคืนผลหลักไม่ได้: %',p->'problems';end if;
 if p->>'already_current'='true' then return p||jsonb_build_object('replayed',true,'cases_changed',0,'runs_created',0);end if;
 if p->>'token' is distinct from p_token then raise exception 'ข้อมูลเปลี่ยน ต้องเปิดทบทวนใหม่';end if;
 select md5(coalesce(string_agg(to_jsonb(e)::text,'' order by id),'')) into cases_before from public.exceptions e where company=v.company and business_date=v.business_date;
 select md5(coalesce(string_agg(to_jsonb(r)::text,'' order by id),'')) into runs_before from public.recon_runs r where company=v.company and business_date=v.business_date;
 primary_before:=md5(to_jsonb(v)::text);
 for receipt in select value from jsonb_array_elements(v.report->'source_files') loop
  update public.source_files set parsed=true,parsed_at=now(),parse_error=null,row_count=(receipt->>'row_count')::integer
  where id::text=receipt->>'id' and (parsed is distinct from true or parse_error is not null or row_count is distinct from (receipt->>'row_count')::integer);
  if found then n:=n+1;end if;
 end loop;
 update public.daily_recon_jobs set last_run_id=v.base_run_id,status='completed',
  parsed_count=(select count(*) from public.source_files f join public.mail_batches mb on mb.id=f.batch_id
   where mb.business_date=v.business_date and upper(coalesce(nullif(f.company,''),mb.company))=upper(v.company)
   and f.file_name~* '\.(xlsx|xlsm|xls|csv|pdf)$' and f.kind=any(array['stm_pdf','pm_statement','bo_main','manual_credit','manual_payment','manual_bonus','comm_req','credit_out'])
   and public.audit_source_file_effectively_parsed(f.id)),
  error_count=0,rerun_requested_at=null,claimed_at=null,claimed_by=null,last_error=null,
  completed_at=coalesce(completed_at,v.accepted_at),updated_at=now() where id=j.id;
 if not exists(select 1 from public.daily_recon_jobs where id=j.id and status='completed' and last_run_id=v.base_run_id)
  or cases_before is distinct from (select md5(coalesce(string_agg(to_jsonb(e)::text,'' order by id),'')) from public.exceptions e where company=v.company and business_date=v.business_date)
  or runs_before is distinct from (select md5(coalesce(string_agg(to_jsonb(r)::text,'' order by id),'')) from public.recon_runs r where company=v.company and business_date=v.business_date)
  or primary_before is distinct from (select md5(to_jsonb(a)::text) from public.manual_primary_results a where id=v.id)
 then raise exception 'สถานะไม่ตรงหรือมีผล/เคสเปลี่ยน ย้อนกลับการคืนผลทั้งหมด';end if;
 insert into public.audit_log(actor,action,entity,target,company,detail,meta)
 values(auth.uid()::text,'manual_primary_head_restored','daily_recon_jobs',j.id::text,v.company,
  'คืนผลหลักที่ยืนยันแล้วและใบอ่านไฟล์เดิม ไม่รันหรือสร้างเคสใหม่',
  jsonb_build_object('business_date',v.business_date,'primary_id',v.id,'prior_head',j.last_run_id,'restored_base_run_id',v.base_run_id,
   'source_receipts_updated',n,'cases_changed',0,'runs_created',0,'cases_hash',cases_before,'runs_hash',runs_before));
 return p||jsonb_build_object('restored',true,'cases_changed',0,'runs_created',0);
end $$;
revoke all on function public.manual_primary_head_recovery_preview(uuid),public.restore_confirmed_manual_primary_head(uuid,text) from public,anon;
grant execute on function public.manual_primary_head_recovery_preview(uuid),public.restore_confirmed_manual_primary_head(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
