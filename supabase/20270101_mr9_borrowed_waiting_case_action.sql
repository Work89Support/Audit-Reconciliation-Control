-- เปิดเคสตามการกดหนึ่งแถวเท่านั้น ไม่ backfill ไม่รัน และไม่แก้เคสเดิม
begin;
set local lock_timeout='5s';
create or replace function public.open_mr9_borrowed_waiting_case(
 p_date date,p_run_id uuid,p_file_id uuid,p_source_row integer,p_primary_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp
set statement_timeout='30s' set lock_timeout='5s' as $$
declare j public.daily_recon_jobs; r public.recon_runs; v public.manual_primary_results;
 f public.source_files; e public.exceptions; w jsonb; pool jsonb; proof jsonb; primary_read jsonb;
 candidates uuid[]; eid uuid; idx integer; n integer; created integer:=0; k text; receipt jsonb;
begin
 if auth.uid() is null or not coalesce(public.current_user_active(),false)
 or coalesce(public.current_app_role(),'') not in('monitor','lead','admin')
 or not coalesce(public.has_company_access('MR9'),false) then
  raise exception 'เฉพาะ Audit ที่มีสิทธิ์ MR9 เปิดเคสรอหลักฐานได้';
 end if;
 if p_date is null or p_file_id is null or p_source_row is null or p_source_row<1 then
  raise exception 'ต้องระบุวันที่ ไฟล์ BO และแถวต้นทางจริง';
 end if;
 select * into strict j from public.daily_recon_jobs
 where company='MR9' and business_date=p_date and not is_archived for update;
 if j.status<>'completed' or j.last_run_id is distinct from p_run_id or j.error_count<>0
 or j.claimed_at is not null or j.rerun_requested_at is not null then
  raise exception 'รอบงานเปลี่ยนหรือยังไม่พร้อม กรุณาโหลดผลล่าสุด';
 end if;
 primary_read:=public.read_manual_primary('MR9',p_date);
 if primary_read->>'stale'='true' then raise exception 'ผลหลักหรือหลักฐานเปลี่ยน ต้องทบทวนก่อนเปิดเคส';end if;
 select * into v from public.manual_primary_results
 where id=nullif(primary_read->>'id','')::uuid and company='MR9' and business_date=p_date for update;
 if v.id is distinct from p_primary_id then raise exception 'ผลหลักเปลี่ยน กรุณาโหลดผลล่าสุด';end if;
 if v.id is not null then
  primary_read:=public.read_manual_primary('MR9',p_date);
  if primary_read is null or primary_read->>'stale'='true' or primary_read->>'id' is distinct from v.id::text
  or v.base_run_id is distinct from p_run_id or v.report->>'quality' is distinct from 'passed'
  or not exists(select 1 from public.manual_primary_case_sets where primary_id=v.id)
  or not exists(select 1 from public.account_recheck_jobs q where q.id=v.recheck_id and q.status='confirmed') then
   raise exception 'ผลหลักหรือหลักฐานเปลี่ยน ต้องทบทวนก่อนเปิดเคส';
  end if;
  if exists(select 1 from public.account_recheck_jobs q where q.company='MR9' and q.business_date=p_date
    and q.status in('queued','running') and q.lease_expires_at>=now()) then
   raise exception 'มีรอบรันมือกำลังทำงาน กรุณารอรอบนี้ก่อน';end if;
  pool:=v.report#>'{summary,waiting_bo}';proof:=v.report->'match_evidence';
 else
  if p_run_id is null or public.audit_run_blocked('MR9',p_date) then
   raise exception 'รอบอัตโนมัติหรือหลักฐานยังไม่พร้อมเปิดเคส';
  end if;
  select * into strict r from public.recon_runs where id=p_run_id for update;
  if r.company<>'MR9' or r.business_date<>p_date then raise exception 'ขอบเขตรอบไม่ตรง';end if;
  pool:=case when j.bo_waiting_snapshot->>'company'='MR9'
    and j.bo_waiting_snapshot->>'business_date'=p_date::text
    and jsonb_typeof(j.bo_waiting_snapshot->'waiting_bo')='array'
   then j.bo_waiting_snapshot->'waiting_bo' else r.summary->'waiting_bo' end;
  proof:=r.summary->'match_evidence';
 end if;
 if jsonb_typeof(pool) is distinct from 'array' then raise exception 'ไม่พบทะเบียน BO รอ STM';end if;
 select count(*),min((ordinality-1)::integer) into n,idx
 from jsonb_array_elements(pool) with ordinality
 where value#>>'{boSource,fileId}'=p_file_id::text and value#>>'{boSource,row}'=p_source_row::text;
 if n<>1 then raise exception 'ไม่พบแถวรอ STM ที่ระบุได้เพียงรายการเดียว';end if;
 w:=pool->idx;
 if w->>'company' is distinct from 'MR9' or w->>'boDate' is distinct from p_date::text
 or coalesce(w->>'direction','') not in('deposit','withdraw','ฝาก','ถอน')
 or coalesce(w->>'systemAmount','')!~'^[0-9]+([.][0-9]+)?$' or (w->>'systemAmount')::numeric<=0
 or coalesce(w->'bankAmount','null'::jsonb)<>'null'::jsonb
 or coalesce(w->'stmSource','null'::jsonb)<>'null'::jsonb
 or coalesce(w#>'{customerDetails,stm}','null'::jsonb)<>'null'::jsonb or nullif(trim(w->>'account'),'') is null
 or nullif(trim(w->>'boRaw'),'') is null
 or trim(split_part(w->>'boRaw','|',6))!~*'^(บัญชี\s*PM\s*บ้านอื่น|ยืม\s*PM\s*(บ้านอื่น|บริษัทอื่น|ต่างบริษัท))([[:space:]]|[0-9]|$)' then
  raise exception 'เปิดได้เฉพาะ BO รอ STM ของบัญชี PM บ้านอื่น MR9';
 end if;
 if public.account_review_hold_id('MR9',p_date,w->>'account',w->>'boTime') is not null then
  raise exception 'บัญชีอยู่ระหว่างพักตรวจ กรุณาตรวจทะเบียนพักก่อน';
 end if;
 select * into strict f from public.source_files where id=p_file_id;
 if f.kind is distinct from 'bo_main' or not coalesce(f.parsed,false) or f.parse_error is not null
 or not exists(select 1 from public.mail_batches b where b.id=f.batch_id
   and coalesce(nullif(f.company,''),b.company)='MR9' and b.business_date=p_date)
 or not exists(select 1 from jsonb_array_elements(public.effective_audit_source_files('MR9',p_date)) x
   where coalesce(x->>'physical_source_file_id',x->>'id')=p_file_id::text
   and x->>'kind'='bo_main' and not coalesce((x->>'excluded')::boolean,false))
 or (v.id is null and not(p_file_id=any(r.file_ids))) then
  raise exception 'ไฟล์ BO ไม่ใช่ฉบับปัจจุบันที่อ่านสำเร็จ';
 end if;
 if exists(select 1 from jsonb_array_elements(coalesce(proof,'[]')) m
   where m#>>'{bo,fileId}'=p_file_id::text and m#>>'{bo,row}'=p_source_row::text) then
  raise exception 'แถวนี้จับคู่แล้ว กรุณาโหลดผลล่าสุด';
 end if;
 -- ล็อกงานเดียวกับตัวรันและตัวเปิดเคสเดิม: คำขอพร้อมกันจึงสร้างได้ครั้งเดียว
 -- ไฟล์เก่าบางฉบับไม่มี checksum: ใช้ไฟล์/แถวจริง และ BO ต้นฉบับครบแถว
 -- สำเนา checksum เดียวกันหรือ BO เดิมครบแถวต้องอ้างเคสเดิม ไม่เทียบจากยอดล้วน
 select array_agg(x.id order by x.id) into candidates from public.exceptions x
 where x.company='MR9' and x.business_date=p_date
 and ((x.customer_details#>>'{source_rows,bo,row}'=p_source_row::text
   and (x.customer_details#>>'{source_rows,bo,fileId}'=p_file_id::text
    or (nullif(trim(f.checksum),'') is not null and exists(select 1 from public.source_files sf
     where sf.id::text=x.customer_details#>>'{source_rows,bo,fileId}' and sf.checksum=f.checksum))))
  or (nullif(trim(x.bo_raw),'') is not null and x.bo_raw=(w->>'boRaw')
   and x.customer_details#>>'{source_rows,bo,fileId}' is not null));
 if coalesce(cardinality(candidates),0)>1 then raise exception 'พบเคสต้นทางซ้ำ ต้องตรวจประวัติก่อน';end if;
 if cardinality(candidates)=1 then
  select * into strict e from public.exceptions where id=candidates[1];
  if e.system_amount is distinct from (w->>'systemAmount')::numeric
   or e.direction is distinct from (case when w->>'direction' in('withdraw','ถอน') then 'ถอน' else 'ฝาก' end) then
   raise exception 'รายละเอียดเคสเดิมไม่ตรงต้นทาง ต้องตรวจประวัติ';
  end if;
  eid:=e.id;
 else
  if v.id is null then
   receipt:=public.register_bo_waiting_cases(p_run_id,jsonb_build_array(w));
   if receipt->>'created' is distinct from '1' then raise exception 'ยังยืนยันการเปิดเคสไม่ได้';end if;
   select id into strict eid from public.exceptions where company='MR9' and business_date=p_date
    and customer_details#>>'{source_rows,bo,fileId}'=p_file_id::text
    and customer_details#>>'{source_rows,bo,row}'=p_source_row::text;
  else
   eid:=gen_random_uuid();
   insert into public.exceptions(id,run_id,code,business_date,occurred_at,company,account,direction,member_code,
    ex_type,type_name,severity,status,track,system_amount,bank_amount,amount_diff,risk_amount,employee,cause,detail,
    bo_raw,bo_date,bo_time,customer_details)
   values(eid,v.base_run_id,'BO-WAIT-'||replace(eid::text,'-',''),p_date,nullif(w->>'boTime','')::time,'MR9',w->>'account',
    case when w->>'direction' in('withdraw','ถอน') then 'ถอน' else 'ฝาก' end,w#>>'{customerDetails,bo,user}',
    'missing_stm','BO รอ STM/PM/หลักฐาน','medium','open','daily',(w->>'systemAmount')::numeric,null,0,0,
    w#>>'{customerDetails,bo,performedBy}','ยังไม่พบหลักฐานคู่ STM/PM · ไม่ใช่ความเสียหายที่ยืนยันแล้ว',
    'อ่าน BO ต้นทางแล้ว · เปิดเคสเพื่อแนบหลักฐานและรอตรวจ STM/PM',w->>'boRaw',p_date,nullif(w->>'boTime','')::time,
    coalesce(w->'customerDetails','{}')||jsonb_build_object('waiting_source',true,'source_rows',
     jsonb_build_object('bo',w->'boSource'),'bo_account_label',w->>'account','manual_primary_id',v.id,
     'manual_primary_row_kind','waiting','manual_primary_row_index',idx));
  end if;
  created:=1;
  select * into strict e from public.exceptions where id=eid;
 end if;
 -- เพิ่มได้เฉพาะทะเบียนเคสของผลหลักปัจจุบัน รายงานที่ยืนยันแล้วไม่ถูกเขียนทับ
 -- เคสปิดแล้วไม่ถูกเปิดหรือผูกใหม่: อ่านประวัติเดิมได้เท่านั้น
 if v.id is not null and e.status not in('closed','approved','damage','cancelled') then
  k:=md5(jsonb_build_object('company','MR9','date',p_date,'direction',w->>'direction',
    'sources',jsonb_build_object('bo',w->'boSource','stm',w->'stmSource'))::text);
  insert into public.manual_primary_case_items(primary_id,row_kind,row_index,source_key,exception_id)
  values(v.id,'waiting',idx,k,eid) on conflict do nothing;
  if not exists(select 1 from public.manual_primary_case_items
   where primary_id=v.id and row_kind='waiting' and row_index=idx and exception_id=eid) then
   raise exception 'ทะเบียนเคสผลหลักเปลี่ยน ต้องโหลดใหม่';
  end if;
  update public.manual_primary_case_sets set case_count=(select count(*) from public.manual_primary_case_items where primary_id=v.id)
   where primary_id=v.id and case_count<>(select count(*) from public.manual_primary_case_items where primary_id=v.id);
 end if;
 insert into public.audit_log(actor,action,entity,target,company,detail,meta)
 values(auth.uid()::text,'mr9_waiting_case_opened','exception',eid::text,'MR9',
  'Audit เปิดดูเคสรอ STM ตามแถวที่เลือก · ไม่รัน ไม่ปิดเคส ไม่เปลี่ยนยอด',
  jsonb_build_object('created',created,'business_date',p_date,'run_id',p_run_id,'primary_id',v.id,
   'source_file_id',p_file_id,'source_row',p_source_row,'status',e.status));
 return jsonb_build_object('case_id',eid,'status',e.status,'created',created,'company','MR9','date',p_date,
  'run_id',p_run_id,'primary_id',v.id,'file_id',p_file_id,'source_row',p_source_row);
end $$;
revoke all on function public.open_mr9_borrowed_waiting_case(date,uuid,uuid,integer,uuid) from public,anon;
grant execute on function public.open_mr9_borrowed_waiting_case(date,uuid,uuid,integer,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
