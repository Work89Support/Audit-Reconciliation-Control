-- Code-only baseline of the previously deployed resolver; no customer records.
CREATE OR REPLACE FUNCTION public.apply_late_bbl_case_resolution(p_file_id uuid, p_result jsonb, p_actor text DEFAULT 'n8n-late-bbl-1100'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 f public.source_files%rowtype;
 b public.mail_batches%rowtype;
 existing public.late_bbl_resolution_batches%rowtype;
 row_data jsonb;
 row_no integer;
 candidate public.exceptions%rowtype;
 candidate_id uuid;
 candidate_count integer;
 reciprocal_count integer;
 closed_count integer:=0;
 ambiguous_count integer:=0;
 unmatched_count integer:=0;
 parsed_count integer:=0;
 v_parse_error text:=nullif(btrim(p_result->>'parse_error'),'');
 rows jsonb:=coalesce(p_result->'ocr_rows','[]'::jsonb);
 normalized_account text;
 normalized_direction text;
 row_amount numeric;
 row_date date;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_file_id::text,0));
 select * into f from public.source_files where id=p_file_id for update;
 if not found then raise exception 'source file not found';end if;
 select * into strict b from public.mail_batches where id=f.batch_id;
 if f.kind<>'stm_pdf' or not (upper(f.file_name) like '%BBL%' or f.file_name like '%ธนาคารกรุงเทพ%') then
 raise exception 'late resolver accepts BBL statement PDF only';
 end if;
 select * into existing from public.late_bbl_resolution_batches where source_file_id=p_file_id;
 if found and existing.outcome in ('completed','review') then return to_jsonb(existing)||jsonb_build_object('idempotent',true);end if;

 parsed_count:=case when jsonb_typeof(rows)='array' then jsonb_array_length(rows) else 0 end;
 insert into public.late_bbl_resolution_batches(source_file_id,company,business_date,outcome,parsed_rows,reason)
 values(p_file_id,upper(coalesce(nullif(f.company,''),b.company)),b.business_date,'processing',parsed_count,v_parse_error)
 on conflict(source_file_id) do update set outcome='processing',parsed_rows=excluded.parsed_rows,
 reason=excluded.reason,updated_at=now();

 update public.source_files set parsed=v_parse_error is null,parsed_at=case when v_parse_error is null then now() else null end,
 row_count=parsed_count,parse_error=v_parse_error where id=p_file_id;
 if coalesce((p_result->>'ocr_used')::boolean,false) then
 insert into public.source_file_ocr(source_file_id,provider,confidence,page_count,line_count,extracted_text,rows,updated_at)
 values(p_file_id,coalesce(nullif(p_result->>'ocr_provider',''),'native_pdf'),nullif(p_result->>'ocr_confidence','')::numeric,
 greatest(coalesce(nullif(p_result->>'ocr_page_count','')::integer,0),0),
 cardinality(regexp_split_to_array(coalesce(p_result->>'ocr_text',''),E'\\r?\\n')),
 left(coalesce(p_result->>'ocr_text',''),40000),rows,now())
 on conflict(source_file_id) do update set provider=excluded.provider,confidence=excluded.confidence,
 page_count=excluded.page_count,line_count=excluded.line_count,extracted_text=excluded.extracted_text,
 rows=excluded.rows,updated_at=now();
 end if;
 -- late_bbl_overlay_queue_v2: update read/review counters before current-case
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
 if v_parse_error is not null then
 update public.late_bbl_resolution_batches set outcome='error',reason=v_parse_error,updated_at=now() where source_file_id=p_file_id;
 return jsonb_build_object('file_id',p_file_id,'outcome','error','reason',v_parse_error,'closed_cases',0);
 end if;

 for row_data in select value from jsonb_array_elements(rows) loop
 begin
 if upper(coalesce(row_data->>'bank',''))<>'BBL' or coalesce((row_data->>'noTime')::boolean,false)=false
 or row_data->>'date'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or row_data->>'amount'!~'^[0-9]+([.][0-9]{1,2})?$'
 or row_data->>'direction' not in ('deposit','withdraw') then
 unmatched_count:=unmatched_count+1;continue;
 end if;
 row_no:=coalesce(nullif(row_data->>'rowNo','')::integer,0);
 if row_no<1 then unmatched_count:=unmatched_count+1;continue;end if;
 normalized_account:=regexp_replace(coalesce(row_data->>'account',''),'[^0-9]','','g');
 normalized_direction:=row_data->>'direction';row_amount:=(row_data->>'amount')::numeric;row_date:=(row_data->>'date')::date;

 select count(*),(array_agg(e.id order by e.id))[1] into candidate_count,candidate_id
 from public.exceptions e
 where e.company=upper(coalesce(nullif(f.company,''),b.company)) and e.business_date=row_date
 and e.status='open' and e.ex_type in ('missing_stm','cross_day')
 and to_jsonb(e)->>'superseded_by_exception_id' is null and e.resolved_at is null
 and to_jsonb(e)->>'manual_pair_id' is null and to_jsonb(e)->>'case_closure_request_id' is null
 and to_jsonb(e)->>'governance_request_id' is null
 and upper(coalesce(e.bank,'BBL')) in ('BBL','ธนาคารกรุงเทพ')
 and regexp_replace(coalesce(e.account,''),'[^0-9]','','g')=normalized_account
 and e.direction=case normalized_direction when 'deposit' then 'ฝาก' else 'ถอน' end
 and e.system_amount=row_amount and public.late_bbl_case_is_current(e.id)
 and not exists(select 1 from public.late_bbl_resolution_items i where i.exception_id=e.id);
 if candidate_count<>1 then
 if candidate_count>1 then ambiguous_count:=ambiguous_count+1;else unmatched_count:=unmatched_count+1;end if;
 continue;
 end if;
 select count(*) into reciprocal_count from jsonb_array_elements(rows) x
 where upper(coalesce(x->>'bank',''))='BBL' and x->>'date'=row_data->>'date'
 and regexp_replace(coalesce(x->>'account',''),'[^0-9]','','g')=normalized_account
 and x->>'direction'=normalized_direction and x->>'amount'~'^[0-9]+([.][0-9]{1,2})?$'
 and (x->>'amount')::numeric=row_amount;
 if reciprocal_count<>1 then ambiguous_count:=ambiguous_count+1;continue;end if;

 select * into candidate from public.exceptions where id=candidate_id and status='open' for update;
 if not found or not public.late_bbl_case_is_current(candidate.id) then unmatched_count:=unmatched_count+1;continue;end if;
 insert into public.late_bbl_resolution_items(source_file_id,source_row,exception_id,amount,account,direction,evidence)
 values(p_file_id,row_no,candidate.id,row_amount,normalized_account,normalized_direction,row_data);
 update public.exceptions set status='closed',auto_closed=true,resolved_at=now(),resolved_by=p_actor,
 late_bbl_source_file_id=p_file_id,closure_rule='late-bbl-exact-open-case-v1',
 resolution_note='ปิดเคสจาก BBL ที่มาช้า: ตรงบริษัท/วัน/บัญชี/ทิศทาง/ยอดแบบ 1:1; ไม่ได้รันกระทบยอดเต็มซ้ำ',updated_at=now()
 where id=candidate.id and status='open';
 insert into public.audit_log(actor,action,entity,target,detail,meta)
 values(p_actor,'late_bbl_case_closed','exception',candidate.id::text,'BBL late file resolved one current open case only',
 jsonb_build_object('source_file_id',p_file_id,'source_row',row_no,'amount',row_amount,'account',normalized_account));
 closed_count:=closed_count+1;
 exception when unique_violation then
 ambiguous_count:=ambiguous_count+1;
 end;
 end loop;

 update public.late_bbl_resolution_batches set outcome=case when ambiguous_count>0 then 'review' else 'completed' end,
 closed_cases=closed_count,ambiguous_rows=ambiguous_count,unmatched_rows=unmatched_count,
 reason=case when ambiguous_count>0 then 'พบแถวที่จับคู่ 1:1 ไม่ได้ จึงไม่ปิดเคสแถวนั้น' else null end,updated_at=now()
 where source_file_id=p_file_id returning * into existing;
 return to_jsonb(existing)||jsonb_build_object('idempotent',false);
end $function$;

CREATE OR REPLACE FUNCTION public.pending_late_bbl_files(p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, job_id uuid, file_name text, storage_path text, kind text, company text, business_date date, checksum text, size_bytes bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select f.id,j.id,f.file_name,f.storage_path,f.kind,
         upper(coalesce(nullif(f.company,''),b.company)),b.business_date,f.checksum,f.size_bytes
  from public.source_files f
  join public.mail_batches b on b.id=f.batch_id
  join public.daily_recon_jobs j on j.company=upper(coalesce(nullif(f.company,''),b.company))
    and j.business_date=b.business_date and j.last_run_id is not null
  join public.recon_runs r on r.id=j.last_run_id
  left join public.late_bbl_resolution_batches x on x.source_file_id=f.id
  where f.kind='stm_pdf'
 and not j.is_archived -- late_bbl_overlay_queue_v2
 and j.status in ('completed','needs_review') and j.rerun_requested_at is null
 and not public.audit_source_scope_managed(j.company,j.business_date)
 and not exists (select 1 from public.audit_run_holds h
 where h.company=j.company and h.business_date=j.business_date and h.paused)
    and (upper(f.file_name) like '%BBL%' or f.file_name like '%ธนาคารกรุงเทพ%')
    and b.business_date between current_date-7 and current_date
    and not (f.id=any(coalesce(r.file_ids,'{}'::uuid[])))
    and (x.source_file_id is null or x.outcome='error')
  order by coalesce(b.received_at,f.created_at),f.created_at
  limit greatest(1,least(coalesce(p_limit,20),100))
$function$
;
