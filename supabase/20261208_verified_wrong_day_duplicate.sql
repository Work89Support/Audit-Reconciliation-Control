-- Quarantine only a byte-identical, already accepted previous-day STM copy.
-- No results, case state, parsed rows or immutable source files are changed.
begin;
set local lock_timeout='5s';

create or replace function public.audit_wrong_day_duplicate_keeper(p_file_id uuid)
returns uuid language sql stable security definer set search_path=public,storage as $fn$
 with source as (
  select f.*,b.business_date,
   substring(f.file_name from '([0-9]{4}-[0-9]{2}-[0-9]{2})') named_day,
   regexp_replace(f.file_name,'[0-9]{4}-[0-9]{2}-[0-9]{2}','<day>','g') stem
  from public.source_files f join public.mail_batches b on b.id=f.batch_id
  where f.id=p_file_id and f.kind='stm_pdf' and f.size_bytes>0
 )
 select k.id from source f
 join storage.objects o on o.bucket_id='audit-files' and o.name=f.storage_path
 join public.source_files k on k.id<>f.id and k.company=f.company and k.kind=f.kind
  and k.file_name=f.file_name and k.size_bytes=f.size_bytes and k.parsed and nullif(k.parse_error,'') is null
 join public.mail_batches kb on kb.id=k.batch_id
 join storage.objects ko on ko.bucket_id='audit-files' and ko.name=k.storage_path
 join public.daily_recon_jobs j on j.company=k.company and j.business_date=kb.business_date
  and not j.is_archived and j.status='completed'
 join public.recon_runs run on run.id=j.last_run_id and run.company=j.company
  and run.business_date=j.business_date and k.id=any(run.file_ids)
 where f.company is not null and f.named_day=to_char(kb.business_date,'YYYY-MM-DD')
 and kb.business_date=f.business_date-1
 and nullif(o.metadata->>'eTag','') is not null and o.metadata->>'eTag'=ko.metadata->>'eTag'
 -- Legacy intake registered rounded KB sizes; compare trusted Storage bytes.
 and coalesce(o.metadata->>'size','')~'^[1-9][0-9]*$'
 and o.metadata->>'size'=ko.metadata->>'size'
 and not exists(select 1 from public.audit_source_revisions r where r.source_file_id=k.id)
 -- Never quarantine the last current-day statement for this account/file stem.
 and exists(
  select 1 from public.source_files current_file join public.mail_batches cb on cb.id=current_file.batch_id
  join storage.objects co on co.bucket_id='audit-files' and co.name=current_file.storage_path
  left join lateral(select * from public.audit_source_revisions where source_file_id=current_file.id order by revision desc limit 1) cr on true
  where current_file.id<>f.id and current_file.company=f.company and current_file.kind='stm_pdf'
  and cb.business_date=f.business_date and coalesce(cr.business_date,cb.business_date)=f.business_date
  and coalesce(cr.company,current_file.company)=f.company and coalesce(cr.kind,current_file.kind)='stm_pdf'
  and not coalesce(cr.excluded,false) and cr.replacement_file_id is null
  and not exists(select 1 from public.audit_source_revisions p where p.replacement_file_id=current_file.id)
  and substring(current_file.file_name from '([0-9]{4}-[0-9]{2}-[0-9]{2})')=to_char(f.business_date,'YYYY-MM-DD')
  and regexp_replace(current_file.file_name,'[0-9]{4}-[0-9]{2}-[0-9]{2}','<day>','g')=f.stem
  and current_file.size_bytes>0 and coalesce(co.metadata->>'size','')~'^[1-9][0-9]*$'
  and nullif(co.metadata->>'eTag','') is not null and co.metadata->>'eTag'<>o.metadata->>'eTag'
 )
 order by k.created_at,k.id limit 1
$fn$;
revoke all on function public.audit_wrong_day_duplicate_keeper(uuid) from public,anon,authenticated;
grant execute on function public.audit_wrong_day_duplicate_keeper(uuid) to service_role;

-- Preserve the existing same-day rule. The second branch has stronger proof
-- and only covers a previous-day native STM that already belongs to a result.
create or replace function public.audit_duplicate_source_keeper(p_file_id uuid)
returns uuid language sql stable security definer set search_path=public,storage as $fn$
 select coalesce((
 select k.id from public.source_files f join public.mail_batches b on b.id=f.batch_id
 join storage.objects o on o.bucket_id='audit-files' and o.name=f.storage_path
 join public.source_files k on k.id<>f.id and k.kind=f.kind and k.size_bytes=f.size_bytes
 join public.mail_batches kb on kb.id=k.batch_id
 join storage.objects ko on ko.bucket_id='audit-files' and ko.name=k.storage_path
 left join lateral(select * from public.audit_source_revisions where source_file_id=k.id order by revision desc limit 1) kr on true
 where f.id=p_file_id and f.kind in ('bo_main','stm_pdf','pm_statement') and f.size_bytes>0
 and coalesce(kr.company,k.company,kb.company)=coalesce(f.company,b.company)
 and coalesce(kr.business_date,kb.business_date)=b.business_date
 and coalesce(kr.kind,k.kind)=f.kind and not coalesce(kr.excluded,false) and kr.replacement_file_id is null
 and not exists(select 1 from public.audit_source_revisions parent where parent.replacement_file_id=k.id)
 and nullif(o.metadata->>'eTag','') is not null and o.metadata->>'eTag'=ko.metadata->>'eTag'
 and (o.metadata->>'size')::bigint>0 and o.metadata->>'size'=ko.metadata->>'size'
 order by k.created_at,k.id limit 1),public.audit_wrong_day_duplicate_keeper(p_file_id))
$fn$;

create or replace function public.classify_pre_run_duplicate_revision()
returns trigger language plpgsql security definer set search_path=public as $fn$
declare f public.source_files; b public.mail_batches; previous public.audit_source_revisions; keeper uuid;
begin
 new.pre_run_duplicate:=false;new.duplicate_of:=null;
 select * into f from public.source_files where id=new.source_file_id;
 select * into b from public.mail_batches where id=f.batch_id;
 select * into previous from public.audit_source_revisions where source_file_id=f.id order by revision desc limit 1;
 if new.company=coalesce(f.company,b.company) and new.business_date=b.business_date
 and new.effective_name=f.file_name and new.replacement_file_id is null
 and (previous.id is null or previous.pre_run_duplicate or not exists(
  select 1 from public.audit_source_revisions r where r.source_file_id=f.id and
  (r.company is distinct from coalesce(f.company,b.company) or r.business_date is distinct from b.business_date
   or r.effective_name is distinct from f.file_name or r.replacement_file_id is not null
   or not ((r.kind='doc_clarify' and not r.excluded) or (r.kind=f.kind and r.excluded)))))
 and ((new.kind='doc_clarify' and not new.excluded) or (new.kind=f.kind and new.excluded))
 and public.audit_scope_not_started(new.company,new.business_date) then
  keeper:=public.audit_duplicate_source_keeper(f.id);
  if keeper is not null then new.pre_run_duplicate:=true;new.duplicate_of:=keeper;end if;
 end if;
 return new;
end $fn$;

-- A scoped forward repair for an already quarantined wrong-day copy. It never
-- lifts an independent hold, an attempted day, a result or a day with any cases.
create or replace function public.release_verified_wrong_day_duplicate(p_file_id uuid,p_expected_revision integer,p_expected_hold_revision integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $fn$
declare f public.source_files;b public.mail_batches;r public.audit_source_revisions;
 h public.audit_run_holds;j public.daily_recon_jobs;nr public.audit_source_revisions;keeper uuid;
begin
 select * into f from public.source_files where id=p_file_id;
 select * into b from public.mail_batches where id=f.batch_id;
 if f.id is null or f.company is null then raise exception 'Source not found';end if;
 perform pg_advisory_xact_lock(hashtext('audit-hold:'||f.company||':'||b.business_date));
 perform 1 from public.daily_recon_jobs where company=f.company
  and business_date in(b.business_date,b.business_date-1) order by company,business_date for update;
 select * into j from public.daily_recon_jobs where company=f.company and business_date=b.business_date and not is_archived;
 select * into f from public.source_files where id=p_file_id for update;
 select * into r from public.audit_source_revisions where source_file_id=f.id order by revision desc limit 1;
 select * into h from public.audit_run_holds where company=f.company and business_date=b.business_date for update;
 if r.pre_run_duplicate and not h.paused and r.revision=p_expected_revision+1 and exists(
  select 1 from public.audit_log where action='release_verified_wrong_day_duplicate' and target=f.id::text
  and (meta->>'prior_revision')::integer=p_expected_revision and (meta->>'prior_hold_revision')::integer=p_expected_hold_revision) then
  return jsonb_build_object('reused',true,'company',f.company,'business_date',b.business_date,'status',j.status);
 end if;
 if r.id is null or r.revision is distinct from p_expected_revision
 or h.revision is distinct from p_expected_hold_revision or h.revision<>1 or not h.paused
 or h.reason is distinct from 'พักหลังแก้ข้อมูลไฟล์: '||left(trim(r.reason),1500)
 or not public.audit_scope_not_started(f.company,b.business_date)
 then raise exception 'Scope changed, independent hold or previous work; keep paused';end if;
 if r.company is distinct from f.company or r.business_date is distinct from b.business_date
 or r.effective_name is distinct from f.file_name or r.replacement_file_id is not null
 or not ((r.kind='doc_clarify' and not r.excluded) or (r.kind=f.kind and r.excluded))
 then raise exception 'Only an unchanged quarantined copy may be released';end if;
 keeper:=public.audit_wrong_day_duplicate_keeper(f.id);
 if keeper is null then raise exception 'Previous-day bytes/result or current-day replacement not verified';end if;
 insert into public.audit_source_revisions(source_file_id,revision,effective_name,company,business_date,kind,replacement_file_id,excluded,original,reason,created_by)
 values(f.id,r.revision+1,r.effective_name,r.company,r.business_date,r.kind,null,r.excluded,to_jsonb(f),
 'ระบบยืนยันไฟล์ซ้ำข้ามวันก่อนเริ่มรอบ อ้างอิงคำขอเดิม: '||left(r.reason,1500),r.created_by) returning * into nr;
 if not nr.pre_run_duplicate or nr.duplicate_of is distinct from keeper
 or public.audit_source_scope_managed(f.company,b.business_date)
 then raise exception 'Other unverified revisions remain; keep paused';end if;
 update public.audit_run_holds set paused=false,revision=h.revision+1,updated_at=now(),
 reason='ปลดพักหลังยืนยันไฟล์ซ้ำข้ามวันก่อนเริ่มรอบ เก็บฉบับย้อนหลังและหลักฐานเดิมครบ'
 where company=f.company and business_date=b.business_date;
 update public.daily_recon_jobs set status='queued',last_error=null,updated_at=now()
 where id=j.id and status='needs_review' and last_run_id is null and coalesce(attempt_count,0)=0;
 if not found then raise exception 'Job state changed; keep paused';end if;
 insert into public.audit_log(actor,action,entity,target,company,detail,meta)
 values('service_role','release_verified_wrong_day_duplicate','source_file',f.id::text,f.company,
 'Verified stored bytes against accepted previous-day result; release untouched current-day scope only',
 jsonb_build_object('business_date',b.business_date,'prior_revision',r.revision,'revision',nr.revision,
 'prior_hold_revision',h.revision,'duplicate_of',keeper,'original_requester',r.created_by,
 'source_preserved',true,'prior_results_cases_preserved',true));
 return jsonb_build_object('reused',false,'company',f.company,'business_date',b.business_date,'status','queued',
  'revision',nr.revision,'duplicate_of',keeper);
end $fn$;
revoke all on function public.release_verified_wrong_day_duplicate(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.release_verified_wrong_day_duplicate(uuid,integer,integer) to service_role;
notify pgrst,'reload schema';
commit;
