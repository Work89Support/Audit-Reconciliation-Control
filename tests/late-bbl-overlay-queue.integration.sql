-- Integration test: run AFTER the migration, in an owner-controlled SQL session.
-- Requires completed AT4/SK8 primaries with handled late BBL evidence.
-- Set audit.bbl_test_date to choose a business day; default is yesterday in Bangkok.
-- Synthetic source receipts and all mutations are ALWAYS rolled back.
begin;
set local statement_timeout='90s';
set local lock_timeout='5s';
do $probe$
declare v_day date:=coalesce(nullif(current_setting('audit.bbl_test_date',true),'')::date,(now() at time zone 'Asia/Bangkok')::date-1);
 v_at4_source uuid;v_sk8_source uuid;fixture_companies integer:=0;
 j public.daily_recon_jobs; outj public.daily_recon_jobs; fixture uuid; p record;
 results jsonb:='[]'; before_runs text; after_runs text; before_cases bigint; before_items bigint; claimed int;
begin
 if exists(select 1 from daily_recon_jobs where status='running' and not is_archived) then raise exception 'active reconciliation exists';end if;
 select md5(string_agg(md5(to_jsonb(r)::text),'' order by r.id)) into before_runs from recon_runs r where r.id in(select last_run_id from daily_recon_jobs where business_date=v_day and not is_archived);
 select count(*) into before_cases from exceptions;
 select count(*) into before_items from late_bbl_resolution_items;
 for p in
 select distinct on(job_row.company) job_row.company,sf.id source_id
 from daily_recon_jobs job_row join recon_runs r on r.id=job_row.last_run_id
 join mail_batches mb on mb.business_date=job_row.business_date
 join source_files sf on sf.batch_id=mb.id and upper(coalesce(nullif(sf.company,''),mb.company))=job_row.company
 join late_bbl_resolution_batches lb on lb.source_file_id=sf.id and lb.outcome in('completed','review')
 where job_row.company in('AT4','SK8') and job_row.business_date=v_day and not job_row.is_archived
 and job_row.status='completed' and job_row.rerun_requested_at is null and not sf.id=any(r.file_ids)
 and not audit_source_scope_managed(job_row.company,job_row.business_date)
 order by job_row.company,sf.created_at desc
 loop
  fixture_companies:=fixture_companies+1;
  if p.company='AT4' then v_at4_source:=p.source_id;else v_sk8_source:=p.source_id;end if;
  begin
   select * into strict j from daily_recon_jobs where company=p.company and business_date=v_day and not is_archived for update;
   if j.status<>'completed' or j.rerun_requested_at is not null then raise exception 'fixture primary not completed';end if;
   fixture:=gen_random_uuid();
   insert into source_files select (jsonb_populate_record(null::source_files,to_jsonb(sf)||jsonb_build_object('id',fixture,'file_name',p.company||'_STM_BBL_ROLLBACK_DW_'||v_day||'.pdf','storage_path','__rollback_fixture__/'||fixture||'.pdf','checksum',repeat(md5(fixture::text),2),'parsed',false,'parsed_at',null,'parse_error',null,'row_count',0,'created_at',now()))).* from source_files sf where id=p.source_id;
   select * into strict outj from daily_recon_jobs where id=j.id;
   if outj.status<>'completed' or outj.rerun_requested_at is not null or outj.last_run_id<>j.last_run_id then raise exception 'source receipt requeued accepted primary %',p.company;end if;
   outj:=refresh_daily_recon_job(j.business_date,j.company);
   if outj.status<>'completed' or outj.rerun_requested_at is not null then raise exception 'refresh requeued late-only input';end if;
   perform * from queue_due_daily_recon_jobs(j.business_date,j.business_date);
   select * into outj from daily_recon_jobs where id=j.id;
   if outj.status<>'completed' or outj.last_run_id<>j.last_run_id then raise exception 'dispatcher queued late BBL';end if;
   if not exists(select 1 from pending_late_bbl_files(100) where id=fixture) then raise exception 'late resolver cannot see new file';end if;
   select count(*) into claimed from claim_daily_recon_job_scoped(j.business_date,j.company);
   if claimed<>0 then raise exception 'full worker claimed late BBL job';end if;
   results:=results||jsonb_build_array(jsonb_build_object('company',p.company,'scenario','unparsed BBL receipt -> refresh -> dispatcher -> late resolver only','ok',true));
   update source_files set parse_error='rollback-only unreadable BBL fixture' where id=fixture;
   perform refresh_daily_recon_job(j.business_date,j.company);
   perform * from queue_due_daily_recon_jobs(j.business_date,j.business_date);
   select * into outj from daily_recon_jobs where id=j.id;
   if outj.status not in('completed','needs_review') or outj.last_run_id<>j.last_run_id then raise exception 'unreadable late BBL queued a full rerun';end if;
   if (apply_late_bbl_case_resolution(fixture,jsonb_build_object('parse_error','rollback-only unreadable BBL fixture','ocr_rows','[]'::jsonb),'rollback-only-test')->>'outcome')<>'error' then raise exception 'bad BBL did not fail closed';end if;
   results:=results||jsonb_build_array(jsonb_build_object('company',p.company,'scenario','unreadable BBL stays reviewable, no full rerun or case close','ok',true));
   perform apply_late_bbl_case_resolution(fixture,jsonb_build_object('parse_error',null,'ocr_rows','[]'::jsonb),'rollback-only-test');
   select * into outj from daily_recon_jobs where id=j.id;
   if outj.status<>'completed' or outj.error_count<>0 or outj.rerun_requested_at is not null or outj.last_run_id<>j.last_run_id then raise exception 'corrected BBL did not clear review bookkeeping';end if;
   results:=results||jsonb_build_array(jsonb_build_object('company',p.company,'scenario','successful retry clears error counters without changing primary','ok',true));
   raise exception using errcode='ZX001',message='rollback successful fixture';
  exception when sqlstate 'ZX001' then null;
  end;
 end loop;
 if fixture_companies<>2 then raise exception 'requires handled late BBL fixtures for AT4 and SK8 on the test day';end if;
 -- Negative control: a newly received non-BBL source must NOT be hidden.
 begin
  select * into strict j from daily_recon_jobs where company='AT4' and business_date=v_day and not is_archived for update;
  fixture:=gen_random_uuid();
  insert into source_files select (jsonb_populate_record(null::source_files,to_jsonb(sf)||jsonb_build_object('id',fixture,'file_name','AT4_PM_ROLLBACK_W_'||v_day||'.csv','kind','pm_statement','storage_path','__rollback_fixture__/'||fixture||'.csv','checksum',repeat(md5(fixture::text),2),'parsed',false,'parsed_at',null,'parse_error',null,'row_count',0,'created_at',now()))).* from source_files sf where id=v_at4_source;
  if is_late_bbl_overlay_file(fixture) or late_bbl_overlay_job_isolated(j.id) then raise exception 'non-BBL incorrectly excluded';end if;
  select * into outj from daily_recon_jobs where id=j.id;
  if outj.status='completed' then raise exception 'non-BBL source lost normal review/requeue behavior';end if;
  results:=results||jsonb_build_array(jsonb_build_object('scenario','non-BBL input retains normal review/requeue behavior','ok',true));
  raise exception using errcode='ZX001',message='rollback successful fixture';
 exception when sqlstate 'ZX001' then null;end;
 -- Explicit operator reruns and live worker leases remain outside isolation.
 begin
  select * into strict j from daily_recon_jobs where company='AT4' and business_date=v_day and not is_archived for update;
  update daily_recon_jobs set rerun_requested_at=now() where id=j.id;
  if late_bbl_overlay_job_isolated(j.id) or is_late_bbl_overlay_file(v_at4_source) then raise exception 'explicit operator retry suppressed';end if;
  results:=results||jsonb_build_array(jsonb_build_object('scenario','explicit operator retry is not treated as late BBL','ok',true));
  raise exception using errcode='ZX001',message='rollback successful fixture';
 exception when sqlstate 'ZX001' then null;end;
 begin
  select * into strict j from daily_recon_jobs where company='AT4' and business_date=v_day and not is_archived for update;
  update daily_recon_jobs set status='running',claimed_at=now(),claimed_by='rollback-only-test' where id=j.id;
  outj:=refresh_daily_recon_job(j.business_date,j.company);
  if outj.status<>'running' or outj.claimed_by<>'rollback-only-test' then raise exception 'active lease not preserved';end if;
  results:=results||jsonb_build_array(jsonb_build_object('scenario','active worker lease preserved','ok',true));
  raise exception using errcode='ZX001',message='rollback successful fixture';
 exception when sqlstate 'ZX001' then null;end;
 -- Reprocessing already handled evidence is idempotent.
 for p in select source_file_id from late_bbl_resolution_batches where source_file_id in(v_at4_source,v_sk8_source) loop
  if (apply_late_bbl_case_resolution(p.source_file_id,'{}'::jsonb,'rollback-only-test')->>'idempotent')<>'true' then raise exception 'resolved batch not idempotent';end if;
 end loop;
 results:=results||jsonb_build_array(jsonb_build_object('scenario','handled BBL batches do not resolve again','ok',true));
 select md5(string_agg(md5(to_jsonb(r)::text),'' order by r.id)) into after_runs from recon_runs r where r.id in(select last_run_id from daily_recon_jobs where business_date=v_day and not is_archived);
 if before_runs is distinct from after_runs or before_cases<>(select count(*) from exceptions) or before_items<>(select count(*) from late_bbl_resolution_items) then raise exception 'runs, cases or evidence lineage changed';end if;
 perform set_config('audit.bbl_test_results',jsonb_build_object('tests',results,'all_primary_runs_unchanged',true,'case_count_unchanged',true,'evidence_links_unchanged',true)::text,true);
end $probe$;
select current_setting('audit.bbl_test_results')::jsonb result;
rollback;
