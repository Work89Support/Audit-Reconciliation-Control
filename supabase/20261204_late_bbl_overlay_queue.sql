-- Route post-primary BBL evidence to the dedicated exact open-case resolver.
-- Function definitions only: installing this migration does not run jobs,
-- resolve cases, mutate source files, change schedules, or change permissions.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $migration$
declare src text; patched text;
begin
 src:=pg_get_functiondef('public.refresh_daily_recon_job(date,text)'::regprocedure);
 patched:=src;
 if position($new$-- late_bbl_overlay_queue_v2: extra BBL belongs to the open-case resolver.
 elsif v_old.status in ('completed','needs_review')
 and v_old.last_run_id is not null
 and v_old.rerun_requested_at is null
 and public.late_bbl_overlay_job_isolated(v_old.id)
 and not public.audit_source_scope_managed(p_company,p_business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=p_company and h.business_date=p_business_date and h.paused)
 and not exists (
 select 1 from public.recon_runs r
 cross join lateral unnest(r.file_ids) original_id
 left join public.source_files original_file on original_file.id=original_id
 where r.id=v_old.last_run_id
 and (original_file.id is null or not public.audit_source_file_effectively_parsed(original_id))
 ) then
 v_status:=case when v_errors>0 then 'needs_review' else 'completed' end;
 elsif v_old.status='completed' and v_files>0 and v_parsed=v_files and v_errors=0 then$new$ in patched)=0 then
  if position($old$elsif v_old.status='completed' and v_files>0 and v_parsed=v_files and v_errors=0 then$old$ in patched)=0 then
   raise exception 'late BBL queue patch anchor missing: refresh_daily_recon_job';
  end if;
  patched:=replace(patched,$old$elsif v_old.status='completed' and v_files>0 and v_parsed=v_files and v_errors=0 then$old$,$new$-- late_bbl_overlay_queue_v2: extra BBL belongs to the open-case resolver.
 elsif v_old.status in ('completed','needs_review')
 and v_old.last_run_id is not null
 and v_old.rerun_requested_at is null
 and public.late_bbl_overlay_job_isolated(v_old.id)
 and not public.audit_source_scope_managed(p_company,p_business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=p_company and h.business_date=p_business_date and h.paused)
 and not exists (
 select 1 from public.recon_runs r
 cross join lateral unnest(r.file_ids) original_id
 left join public.source_files original_file on original_file.id=original_id
 where r.id=v_old.last_run_id
 and (original_file.id is null or not public.audit_source_file_effectively_parsed(original_id))
 ) then
 v_status:=case when v_errors>0 then 'needs_review' else 'completed' end;
 elsif v_old.status='completed' and v_files>0 and v_parsed=v_files and v_errors=0 then$new$);
 end if;
 if patched is distinct from src then execute patched;end if;
 src:=pg_get_functiondef('public.queue_due_daily_recon_jobs_with_late_bbl_full_queue(date,date)'::regprocedure);
 patched:=src;
 if position($new$and not public.audit_source_file_effectively_parsed(f.id) and f.parse_error is null
 and not public.is_late_bbl_overlay_file(f.id) -- late_bbl_overlay_queue_v2$new$ in patched)=0 then
  if position($old$and not public.audit_source_file_effectively_parsed(f.id) and f.parse_error is null$old$ in patched)=0 then
   raise exception 'late BBL queue patch anchor missing: queue_due_daily_recon_jobs_with_late_bbl_full_queue';
  end if;
  patched:=replace(patched,$old$and not public.audit_source_file_effectively_parsed(f.id) and f.parse_error is null$old$,$new$and not public.audit_source_file_effectively_parsed(f.id) and f.parse_error is null
 and not public.is_late_bbl_overlay_file(f.id) -- late_bbl_overlay_queue_v2$new$);
 end if;
 if patched is distinct from src then execute patched;end if;
 src:=pg_get_functiondef('public.queue_due_daily_recon_jobs(date,date)'::regprocedure);
 patched:=src;
 if position($new$and not public.audit_source_file_effectively_parsed(f.id)
 and not public.is_late_bbl_overlay_file(f.id) -- late_bbl_overlay_queue_v2$new$ in patched)=0 then
  if position($old$and not public.audit_source_file_effectively_parsed(f.id)$old$ in patched)=0 then
   raise exception 'late BBL queue patch anchor missing: queue_due_daily_recon_jobs';
  end if;
  patched:=replace(patched,$old$and not public.audit_source_file_effectively_parsed(f.id)$old$,$new$and not public.audit_source_file_effectively_parsed(f.id)
 and not public.is_late_bbl_overlay_file(f.id) -- late_bbl_overlay_queue_v2$new$);
 end if;
 if patched is distinct from src then execute patched;end if;
 src:=pg_get_functiondef('public.apply_late_bbl_case_resolution(uuid,jsonb,text)'::regprocedure);
 patched:=src;
 if position($new$-- late_bbl_overlay_queue_v2: update read/review counters before current-case
 -- checks. Never refresh active, explicitly retried or managed primary scopes.
 perform public.refresh_daily_recon_job(b.business_date,upper(coalesce(nullif(f.company,''),b.company)))
 where exists (select 1 from public.daily_recon_jobs j
 where j.company=upper(coalesce(nullif(f.company,''),b.company))
 and j.business_date=b.business_date and not j.is_archived
 and j.status in ('completed','needs_review') and j.rerun_requested_at is null
 and public.late_bbl_overlay_job_isolated(j.id)
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=j.company and h.business_date=j.business_date and h.paused));
 if v_parse_error is not null then$new$ in patched)=0 then
  if position($old$if v_parse_error is not null then$old$ in patched)=0 then
   raise exception 'late BBL queue patch anchor missing: apply_late_bbl_case_resolution';
  end if;
  patched:=replace(patched,$old$if v_parse_error is not null then$old$,$new$-- late_bbl_overlay_queue_v2: update read/review counters before current-case
 -- checks. Never refresh active, explicitly retried or managed primary scopes.
 perform public.refresh_daily_recon_job(b.business_date,upper(coalesce(nullif(f.company,''),b.company)))
 where exists (select 1 from public.daily_recon_jobs j
 where j.company=upper(coalesce(nullif(f.company,''),b.company))
 and j.business_date=b.business_date and not j.is_archived
 and j.status in ('completed','needs_review') and j.rerun_requested_at is null
 and public.late_bbl_overlay_job_isolated(j.id)
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=j.company and h.business_date=j.business_date and h.paused));
 if v_parse_error is not null then$new$);
 end if;
 if patched is distinct from src then execute patched;end if;
 src:=pg_get_functiondef('public.pending_late_bbl_files(integer)'::regprocedure);
 patched:=src;
 if position($new$where f.kind='stm_pdf'
 and not j.is_archived -- late_bbl_overlay_queue_v2
 and j.status in ('completed','needs_review') and j.rerun_requested_at is null
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=j.company and h.business_date=j.business_date and h.paused)$new$ in patched)=0 then
  if position($old$where f.kind='stm_pdf'$old$ in patched)=0 then
   raise exception 'late BBL queue patch anchor missing: pending_late_bbl_files';
  end if;
  patched:=replace(patched,$old$where f.kind='stm_pdf'$old$,$new$where f.kind='stm_pdf'
 and not j.is_archived -- late_bbl_overlay_queue_v2
 and j.status in ('completed','needs_review') and j.rerun_requested_at is null
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=j.company and h.business_date=j.business_date and h.paused)$new$);
 end if;
 if patched is distinct from src then execute patched;end if;
 src:=pg_get_functiondef('public.apply_late_bbl_case_resolution(uuid,jsonb,text)'::regprocedure);
 patched:=src;
 patched:=replace(patched,$old$'^\\d{4}-\\d{2}-\\d{2}$'$old$,$new$'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'$new$);
 patched:=replace(patched,$old$'^\\d+(\\.\\d{1,2})?$'$old$,$new$'^[0-9]+([.][0-9]{1,2})?$'$new$);
 patched:=replace(patched,$old$'\\D'$old$,$new$'[^0-9]'$new$);
 if position($check$'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'$check$ in patched)=0
 or position($check$'^[0-9]+([.][0-9]{1,2})?$'$check$ in patched)=0
 or position($check$'[^0-9]'$check$ in patched)=0 then
 raise exception 'late BBL resolver format validation anchor missing';end if;
 if patched is distinct from src then execute patched;end if;
end $migration$;
notify pgrst,'reload schema';
commit;
