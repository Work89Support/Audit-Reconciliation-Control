-- Keep daily completion independent from an all-company historical scan.
-- All identity, ambiguity, reservation, source and closed-case predicates remain.
-- The global reviewer stays available for the separate evidence-only follow-up.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ declare body text:=pg_get_functiondef('public.review_cross_day_backlog_after_finish()'::regprocedure);begin
 if strpos(body,'review_cross_day_backlog((now()')=0 and strpos(body,'review_cross_day_backlog_for_run(new.last_run_id)')=0 then raise exception 'Unexpected completion reviewer; inspect before applying';end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.review_cross_day_backlog_for_run(p_run_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '120s'
AS $function$
declare v_closed integer:=0; v_open integer; v_paired_cases integer:=0; v_company text;
begin
 select j.company into v_company from public.daily_recon_jobs j join public.recon_runs r on r.id=j.last_run_id
 where r.id=p_run_id and j.status='completed' and not j.is_archived
 and r.company=j.company and r.business_date=j.business_date
 and r.summary->>'source_parser_completion'='true';
 if not found then return jsonb_build_object('skipped',true,'reason','run_not_current_completed');end if;
 if not pg_try_advisory_xact_lock(hashtext('cross-day-backlog-review-v1')) then
 return jsonb_build_object('busy',true,'closed',0);
 end if;
 -- Seed only cases that the newly accepted evidence can affect. Cases never age out.
 with fresh_pairs as materialized (
 select ev->>'account' account,ev->>'direction' direction,
 coalesce(ev#>>'{bo,boDate}',ev#>>'{bo,date}') bo_date,ev#>>'{customer,bo,user}' bo_user
 from public.recon_runs r cross join lateral jsonb_array_elements(r.summary->'match_evidence') ev where r.id=p_run_id
 ), targets as materialized (
 select e.* from exceptions e join daily_recon_jobs j on j.last_run_id=e.run_id
 where not j.is_archived and j.status='completed'
 and e.ex_type='cross_day' and e.status in('open','clarifying','answered')
 and e.superseded_by_exception_id is null and e.company=v_company
 and not public.worker_primary_scope_protected(e.company,e.business_date)
 and exists(select 1 from fresh_pairs fresh where fresh.bo_date=e.business_date::text
 and fresh.account=e.account and fresh.direction=case e.direction when 'ฝาก' then 'deposit' when 'ถอน' then 'withdraw' end
 and fresh.bo_user=e.customer_details#>>'{bo,user}')
), runs as materialized (
 select r.* from daily_recon_jobs j join recon_runs r on r.id=j.last_run_id
 where not j.is_archived and j.status='completed'
 and r.summary->>'source_parser_completion'='true'
 and exists(select 1 from targets t where t.company=r.company and t.business_date<=r.business_date
 and (nullif(t.customer_details#>>'{source_rows,bo,fileId}','') is null
 or t.customer_details#>>'{source_rows,bo,fileId}'=any(r.file_ids::text[])))
), pairs as materialized (
 select r.id run_id,r.business_date run_date,r.company,r.file_ids,ev,
 ev#>>'{bo,fileId}' bo_file,ev#>>'{bo,row}' bo_row,
 concat_ws('|',upper(r.company),ev->>'account',ev->>'direction',ev#>>'{bo,fileId}',ev#>>'{bo,row}') physical_bo_key,
 concat_ws('|',upper(r.company),ev->>'account',ev->>'direction',ev#>>'{stm,fileId}',ev#>>'{stm,row}') stm_key
 from runs r cross join lateral jsonb_array_elements(r.summary->'match_evidence') ev
), proof as materialized (
 select t.id,t.company,t.business_date,t.run_id target_run_id,p.run_id,p.run_date,
 p.ev,p.physical_bo_key,p.stm_key,
 case when nullif(t.customer_details#>>'{source_rows,bo,fileId}','') is not null then 'physical_source' else 'legacy_exact_identity' end proof_mode,
 concat_ws('|',upper(t.company),p.ev->>'account',p.ev->>'direction',
 coalesce(p.ev#>>'{bo,boDate}',p.ev#>>'{bo,date}'),p.ev#>>'{customer,bo,reference}',p.ev#>>'{customer,bo,user}') legacy_bo_key
 from targets t join pairs p on p.company=t.company
 and coalesce(p.ev#>>'{bo,boDate}',p.ev#>>'{bo,date}')=t.business_date::text
 and p.ev->>'account'=t.account
 and p.ev->>'direction'=case t.direction when 'ฝาก' then 'deposit' when 'ถอน' then 'withdraw' end
 and p.ev#>>'{customer,bo,user}'=t.customer_details#>>'{bo,user}'
 where p.run_date>=t.business_date
 and coalesce(p.ev->>'manualReview','false')='false'
 and coalesce(p.ev->>'boAmount','')~'^[0-9]+([.][0-9]+)?$'
 and coalesce(p.ev->>'stmAmount','')~'^[0-9]+([.][0-9]+)?$'
 and (p.ev->>'boAmount')::numeric=t.system_amount
 and (p.ev->>'stmAmount')::numeric=t.system_amount
 and coalesce(t.customer_details#>>'{bo,user}','')<>''
 and coalesce(p.ev#>>'{bo,noTime}','true')='false'
 and t.occurred_at is not null
 and (p.ev#>>'{bo,sec}')::integer=extract(epoch from t.occurred_at::time)::integer
 and coalesce(p.ev#>>'{stm,row}','')<>''
 and coalesce(p.bo_row,'')<>''
 and (
 (nullif(t.customer_details#>>'{source_rows,bo,fileId}','') is not null
 and p.bo_file=t.customer_details#>>'{source_rows,bo,fileId}'
 and p.bo_row=t.customer_details#>>'{source_rows,bo,row}')
 or (nullif(t.customer_details#>>'{source_rows,bo,fileId}','') is null
 and t.customer_details#>>'{bo,reference}' ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,}$'
 and t.customer_details#>>'{bo,reference}' ~ '[0-9]'
 and p.ev#>>'{customer,bo,reference}'=t.customer_details#>>'{bo,reference}'
 and (
 (coalesce(p.ev#>>'{customer,stm,user}','')<>'' and p.ev#>>'{customer,stm,user}'=p.ev#>>'{customer,bo,user}')
 or p.ev#>>'{customer,stm,reference}'=p.ev#>>'{customer,bo,reference}'
 or p.ev->>'providerIdentityMatched'='true'
 or p.ev->>'xbProviderRefMatched'='true'
 or (p.ev#>>'{stm,noTime}'='false' and p.ev#>>'{stm,date}'=p.ev#>>'{bo,date}'
 and coalesce(p.ev->>'timeDifferenceSeconds','')~'^[0-9]+$'
 and (p.ev->>'timeDifferenceSeconds')::integer<=600)
 ))
 )
 and exists(select 1 from source_files f where f.id::text=p.bo_file and f.id=any(p.file_ids) and f.parsed and f.parse_error is null)
 and exists(select 1 from source_files f where f.id::text=p.ev#>>'{stm,fileId}' and f.id=any(p.file_ids) and f.parsed and f.parse_error is null)
), unique_saved_pairs as materialized (
 select distinct on(id,physical_bo_key,stm_key) * from proof
 order by id,physical_bo_key,stm_key,run_date,run_id
), counted as materialized (
 select *,count(*) over(partition by id) case_count,
 count(*) over(partition by physical_bo_key) bo_count,
 count(*) over(partition by stm_key) stm_count from unique_saved_pairs
), eligible as materialized (
 select * from counted c where case_count=1 and bo_count=1 and stm_count=1
 and not exists(select 1 from cross_day_closure_evidence x
 where x.exception_id=c.id or x.bo_key in(c.physical_bo_key,c.legacy_bo_key) or x.stm_key=c.stm_key)
), reserved as (
 insert into cross_day_closure_evidence(exception_id,evidence_run_id,evidence_key,stm_key,bo_key,evidence)
 select id,run_id,md5(physical_bo_key||'|'||stm_key),stm_key,physical_bo_key,
 ev||jsonb_build_object('crossDayProofMode',proof_mode)
 from eligible on conflict do nothing returning *
 ), closed as (
 update exceptions e set status='closed',auto_closed=true,resolved_at=now(),
 resolved_by='system:n8n-cross-day-backlog',closing_run_id=p.evidence_run_id,
 closure_rule='reserved-unique-bo-identity-match',
 resolution_note='ปิดเคสข้ามวันโดยระบบ — ยืนยัน BO เดิมจากไฟล์/แถว หรือ Ref/User/วัน/เวลาเดิม พร้อมตัวตน STM ในคู่ที่ยอมรับแล้ว จองหลักฐาน 1:1 ไม่ใช้ซ้ำ ไม่รันยอดวันเก่าใหม่',updated_at=now()
 from reserved p join eligible s on s.id=p.exception_id
 where e.id=p.exception_id and e.run_id=s.target_run_id
 and e.status in('open','clarifying','answered') and e.superseded_by_exception_id is null
 returning e.id,p.evidence_run_id,p.evidence_key
 ) insert into audit_log(actor,action,entity,target,detail,meta)
 select 'system:n8n-cross-day-backlog','cross_day_backlog_closed','exception',id::text,
 'All-date source-identity review; evidence reserved, financial amounts and accepted runs unchanged',
 jsonb_build_object('closing_run_id',evidence_run_id,'evidence_key',evidence_key,'financial_approval',false,'review_version','all-dates-source-identity-v2')
 from closed;
 get diagnostics v_closed=row_count;
 -- Also pair outstanding STM cases; do not regenerate a historical reconciliation.
 with current_cases as materialized (
 select e.*,r.file_ids from exceptions e
 join daily_recon_jobs j on j.last_run_id=e.run_id join recon_runs r on r.id=j.last_run_id
 where not j.is_archived and j.status='completed' and r.summary->>'source_parser_completion'='true'
 and e.status in('open','clarifying','answered') and e.superseded_by_exception_id is null
 and e.ex_type in('cross_day','missing_bo') and e.company=v_company
 and not public.worker_primary_scope_protected(e.company,e.business_date)
), raw_candidates as materialized (
 select b.id bo_case,s.id stm_case,b.company,b.account,b.direction,b.business_date,b.run_id bo_run,s.run_id stm_run,
 b.occurred_at bo_time,s.occurred_at stm_time,s.business_date stm_date,
 b.customer_details bo_details,s.customer_details stm_details,
 concat_ws('|',upper(b.company),b.account,case b.direction when 'ฝาก' then 'deposit' else 'withdraw' end,
 b.customer_details#>>'{source_rows,bo,fileId}',b.customer_details#>>'{source_rows,bo,row}') bo_key,
 concat_ws('|',upper(s.company),s.account,case s.direction when 'ฝาก' then 'deposit' else 'withdraw' end,
 s.customer_details#>>'{source_rows,stm,fileId}',s.customer_details#>>'{source_rows,stm,row}') stm_key,
 extract(epoch from (s.business_date+s.occurred_at)-(b.business_date+b.occurred_at)) delta_seconds,
 b.system_amount amount
 from current_cases b join current_cases s on b.company=s.company and b.account=s.account
 and b.direction=s.direction and s.business_date between b.business_date and b.business_date+1
 and b.system_amount=s.bank_amount
 and b.customer_details#>>'{bo,user}'=s.customer_details#>>'{stm,user}'
 and b.customer_details#>>'{bo,account}'=s.customer_details#>>'{stm,account}'
 where b.ex_type='cross_day' and s.ex_type='missing_bo' and (b.run_id=p_run_id or s.run_id=p_run_id)
 and coalesce(s.system_amount,0)=0 and b.system_amount>0
 and b.customer_details#>>'{bo,user}' ~ '[0-9]'
 and length(b.customer_details#>>'{bo,user}')>=6
 and b.customer_details#>>'{bo,account}' ~ '^[0-9]{6,}$'
 and extract(epoch from (s.business_date+s.occurred_at)-(b.business_date+b.occurred_at)) between -600 and 600
 and nullif(b.customer_details#>>'{source_rows,bo,row}','') is not null
 and nullif(s.customer_details#>>'{source_rows,stm,row}','') is not null
 and exists(select 1 from source_files f where f.id::text=b.customer_details#>>'{source_rows,bo,fileId}' and f.id=any(b.file_ids) and f.parsed and f.parse_error is null)
 and exists(select 1 from source_files f where f.id::text=s.customer_details#>>'{source_rows,stm,fileId}' and f.id=any(s.file_ids) and f.parsed and f.parse_error is null)
), counted as materialized (
 select *,count(*) over(partition by bo_case) bo_case_count,count(*) over(partition by stm_case) stm_case_count,
 count(*) over(partition by bo_key) bo_count,count(*) over(partition by stm_key) stm_count from raw_candidates
), eligible as materialized (
 select c.* from counted c where bo_case_count=1 and stm_case_count=1 and bo_count=1 and stm_count=1
 and not exists(select 1 from cross_day_closure_evidence x where x.exception_id in(c.bo_case,c.stm_case)
 or x.bo_key in(c.bo_key,concat_ws('|',upper(c.company),c.account,
 case c.direction when 'ฝาก' then 'deposit' else 'withdraw' end,
 c.business_date::text,c.bo_details#>>'{bo,reference}',c.bo_details#>>'{bo,user}')) or x.stm_key=c.stm_key)
 and not exists(select 1 from daily_recon_jobs j join recon_runs r on r.id=j.last_run_id
 cross join lateral jsonb_array_elements(r.summary->'match_evidence') ev
 where not j.is_archived and j.status='completed' and r.company=c.company
 and ((ev#>>'{stm,fileId}'=c.stm_details#>>'{source_rows,stm,fileId}' and ev#>>'{stm,row}'=c.stm_details#>>'{source_rows,stm,row}')
 or (ev#>>'{bo,fileId}'=c.bo_details#>>'{source_rows,bo,fileId}' and ev#>>'{bo,row}'=c.bo_details#>>'{source_rows,bo,row}')))
), locked as materialized (
 select e.id from exceptions e join eligible c on e.id in(c.bo_case,c.stm_case)
 where e.status in('open','clarifying','answered') and e.superseded_by_exception_id is null
 and e.run_id=case when e.id=c.bo_case then c.bo_run else c.stm_run end
 for update of e
 ), reserved as (
 insert into cross_day_closure_evidence(exception_id,evidence_run_id,evidence_key,stm_key,bo_key,evidence)
 select c.bo_case,c.stm_run,md5(c.bo_key||'|'||c.stm_key),c.stm_key,c.bo_key,
 jsonb_build_object('company',c.company,'account',c.account,'direction',case c.direction when 'ฝาก' then 'deposit' else 'withdraw' end,
 'boAmount',c.amount,'stmAmount',c.amount,'manualReview',false,'method','reserved-existing-bo-stm-case-pair',
 'bo',jsonb_build_object('fileId',c.bo_details#>>'{source_rows,bo,fileId}','row',c.bo_details#>>'{source_rows,bo,row}','date',c.business_date,'sec',extract(epoch from c.bo_time),'noTime',false),
 'stm',jsonb_build_object('fileId',c.stm_details#>>'{source_rows,stm,fileId}','row',c.stm_details#>>'{source_rows,stm,row}','date',c.stm_date,'sec',extract(epoch from c.stm_time),'noTime',false),
 'customer',jsonb_build_object('bo',c.bo_details->'bo','stm',c.stm_details->'stm'),
 'bo_case_id',c.bo_case,'stm_case_id',c.stm_case,'timeDifferenceSeconds',abs(c.delta_seconds),'financial_approval',false)
 from eligible c where (select count(*) from locked l where l.id in(c.bo_case,c.stm_case))=2
 on conflict do nothing returning *
 ), closed as (
 update exceptions e set status='closed',auto_closed=true,resolved_at=now(),
 resolved_by='system:n8n-cross-day-backlog',closing_run_id=r.evidence_run_id,
 closure_rule='reserved-existing-bo-stm-case-pair',
 resolution_note='ปิดเคสข้ามวันโดยระบบ — จับคู่ BO เดิมกับ STM ค้าง ยืนยัน User และบัญชีลูกค้า บัญชีระบบ ทิศทาง ยอด และเวลาภายใน 10 นาที จองหลักฐาน 1:1 ปิดเคสคู่กัน ไม่กระทบยอดเดิมใหม่',
 customer_details=coalesce(e.customer_details,'{}'::jsonb)||jsonb_build_object('cross_day_pair',jsonb_build_object('bo_case_id',c.bo_case,'stm_case_id',c.stm_case,'evidence_key',r.evidence_key)),updated_at=now()
 from reserved r join eligible c on c.bo_case=r.exception_id
 where e.id in(c.bo_case,c.stm_case) and e.status in('open','clarifying','answered')
 and e.run_id=case when e.id=c.bo_case then c.bo_run else c.stm_run end
 and e.superseded_by_exception_id is null
 returning e.id,r.evidence_run_id,r.evidence_key,e.ex_type
 ) insert into audit_log(actor,action,entity,target,detail,meta)
 select 'system:n8n-cross-day-backlog','cross_day_existing_case_pair_closed','exception',id::text,
 'Existing BO and STM cases paired by source, full user, customer account and time; no financial amount changes',
 jsonb_build_object('closing_run_id',evidence_run_id,'evidence_key',evidence_key,'financial_approval',false,'review_version','all-dates-source-identity-v2-stm-orphans','case_type',ex_type)
 from closed;
 get diagnostics v_paired_cases=row_count;
 v_closed:=v_closed+v_paired_cases;
 select count(*) into v_open from exceptions e join daily_recon_jobs j on j.last_run_id=e.run_id
 where not j.is_archived and j.status='completed' and e.ex_type='cross_day' and e.company=v_company
 and e.status in('open','clarifying','answered') and e.superseded_by_exception_id is null;
 return jsonb_build_object('scope','new_run_evidence_all_case_dates','company',v_company,'run_id',p_run_id,'closed',v_closed,'remaining',v_open,'rule','reserved-unique-bo-identity-match');
end $function$
;
revoke all on function public.review_cross_day_backlog_for_run(uuid) from public,anon,authenticated;
grant execute on function public.review_cross_day_backlog_for_run(uuid) to service_role;
create or replace function public.review_cross_day_backlog_after_finish()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform public.review_cross_day_backlog_for_run(new.last_run_id);
 return new;
end $$;
comment on function public.review_cross_day_backlog_for_run(uuid) is
 'Review only new-run opportunities across all outstanding case dates, retaining all accepted-run ambiguity checks and exact source reservations.';
notify pgrst,'reload schema';
commit;
