-- MR9 may reconcile received PM against BO without waiting for a bank PDF.
-- Missing account evidence stays in summary.waiting_bo; it is not a match,
-- a loss or permission to create/close a case. Existing quality/primary gates
-- and worker leases remain unchanged. Refresh only the intended open job
-- separately after deployment; never requeue historical accepted reports here.
begin;

update public.recon_requirements
set required_groups='[["stm_pdf","pm_statement"],["bo_main","manual_credit","manual_payment"]]'::jsonb,
    note='MR9: มี BO และ STM/PM อย่างน้อยหนึ่งไฟล์ให้กระทบยอดส่วนที่ได้รับได้; บัญชีที่ยังไม่มี STM/PM คงรอหลักฐาน ไม่จับคู่ฝืน ไม่สร้างเคสจากรายการรอ และไม่พักทั้งบริษัท',
    updated_at=now()
where company='MR9';

-- Keep the production BO-first receipt check on clean installations too.
-- Missing account evidence is represented by the worker's waiting rows,
-- rather than a company-wide source-completeness hold. Other preflight
-- warnings (parse errors, source/date/scope changes and holds) still apply.
create or replace function public.mr9_bo_first_preflight_warnings(p_company text,p_result jsonb)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare coverage jsonb:=p_result#>'{summary,bo_first}';
begin
 if p_company<>'MR9' then return '[]'::jsonb;end if;
 if jsonb_typeof(coverage) is distinct from 'object' then
  return jsonb_build_array(jsonb_build_object('code','mr9_bo_first_receipt_missing',
   'detail','MR9 ไม่มีใบรับรอง BO-first จากตัวประมวลผล ห้ามใช้ผลอัตโนมัติจนกว่าจะตรวจแหล่งข้อมูลครบ'));
 end if;
 return '[]'::jsonb;
end $$;
revoke all on function public.mr9_bo_first_preflight_warnings(text,jsonb) from public,anon,authenticated;
grant execute on function public.mr9_bo_first_preflight_warnings(text,jsonb) to service_role;

-- Preserve the installed exact-row materializer for every other company and
-- prior MR9 date. New MR9 waiting evidence remains in the saved report and
-- snapshot, without automatically becoming actual exception records.
do $copy$ declare d text; begin
 if to_regprocedure('public.materialize_bo_waiting_cases_before_mr9_retained(uuid)') is null then
  d:=pg_get_functiondef('public.materialize_bo_waiting_cases_for_job(uuid)'::regprocedure);
  execute replace(d,'FUNCTION public.materialize_bo_waiting_cases_for_job(',
    'FUNCTION public.materialize_bo_waiting_cases_before_mr9_retained(');
 end if;
end $copy$;
revoke all on function public.materialize_bo_waiting_cases_before_mr9_retained(uuid) from public,anon,authenticated;

create or replace function public.materialize_bo_waiting_cases_for_job(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=public
set statement_timeout='30s' as $$
declare j public.daily_recon_jobs;
begin
 select * into strict j from public.daily_recon_jobs where id=p_job_id for update;
 if j.company='MR9' and j.business_date>=date '2026-12-21' then
  return jsonb_build_object('job_id',j.id,'company',j.company,'business_date',j.business_date,
   'created',0,'existing',0,'matched',0,'skipped',true,'reason','mr9_waiting_retained_without_cases');
 end if;
 return public.materialize_bo_waiting_cases_before_mr9_retained(p_job_id);
end $$;

commit;
