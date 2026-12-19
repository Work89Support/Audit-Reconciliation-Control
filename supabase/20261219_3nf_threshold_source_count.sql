-- Project a redundant threshold notice onto its exact existing BO cash case.
-- Preserve the original report and warning, amounts, source rows and case history.
begin;
set local lock_timeout='5s';

create or replace function public.manual_primary_3nf_threshold_links(p_report jsonb)
returns table(warning_index integer,source_index integer)
language sql immutable set search_path=public,pg_temp as $$
 with rows as (
  select (n-1)::integer idx,r from jsonb_array_elements(coalesce(p_report->'exceptions','[]')) with ordinality x(r,n)
 ), candidates as (
  select a.idx warning_index,b.idx source_index,
   count(*) over(partition by a.idx) hosts,
   count(*) over(partition by b.idx) warnings
  from rows a join rows b on a.idx<>b.idx
   and a.r->>'company'='3NF' and b.r->>'company'='3NF' and p_report->>'company'='3NF'
   and a.r->>'business_date'=b.r->>'business_date'
   and a.r->>'business_date'=coalesce(p_report->>'business_date',p_report->>'date')
   and a.r->>'direction'=b.r->>'direction' and a.r->>'direction' in ('ฝาก','ถอน')
   and a.r->>'bank'=b.r->>'bank' and a.r->>'bank' in ('KBANK','SCB')
   and a.r->>'account'=a.r->>'bank' and b.r->>'account' ~ '^[0-9]{10}$'
   and a.r->>'bo_raw'=b.r->>'bo_raw' and length(a.r->>'bo_raw')>0
   and a.r->>'bo_date'=b.r->>'bo_date' and a.r->>'bo_date'=a.r->>'business_date'
   and a.r->>'bo_time'=b.r->>'bo_time' and a.r->>'bo_time' ~ '^[0-9]{2}:[0-9]{2}:[0-9]{2}$'
   and a.r->'system_amount'=b.r->'system_amount' and jsonb_typeof(a.r->'system_amount')='number'
   and public.manual_primary_annotation_money(a.r->>'system_amount')>0
   and a.r->'risk_amount'=b.r->'risk_amount' and a.r->'amount_diff'=b.r->'amount_diff'
   and coalesce(a.r->>'currency','THB')=coalesce(b.r->>'currency','THB')
   and a.r#>'{customer_details,source_rows}'=b.r#>'{customer_details,source_rows}'
  where a.r->>'ex_type'='large_amount' and b.r->>'ex_type' in ('missing_stm','cross_day')
   and coalesce(a.r->'bank_amount','null')='null'::jsonb
   and coalesce(b.r->'bank_amount','null')='null'::jsonb
   and coalesce(a.r#>'{customer_details,source_rows,stm}','null')='null'::jsonb
   and a.r#>>'{customer_details,source_rows,bo,fileId}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and a.r#>>'{customer_details,source_rows,bo,row}' ~ '^[1-9][0-9]*$'
   and not exists(select 1 from jsonb_array_elements(coalesce(p_report->'match_evidence','[]')) m
    where m#>>'{bo,fileId}'=a.r#>>'{customer_details,source_rows,bo,fileId}'
     and m#>>'{bo,row}'=a.r#>>'{customer_details,source_rows,bo,row}')
   and not exists(select 1 from jsonb_array_elements(coalesce(p_report#>'{summary,waiting_bo}','[]')) w
    where w#>>'{boSource,fileId}'=a.r#>>'{customer_details,source_rows,bo,fileId}'
     and w#>>'{boSource,row}'=a.r#>>'{customer_details,source_rows,bo,row}')
 ) select warning_index,source_index from candidates where hosts=1 and warnings=1
$$;

-- Retire the earlier counting-only draft: case-set source keys also require
-- one cash case per physical row. Restore its original validator unchanged.
do $$declare d text;begin
 if to_regprocedure('public.manual_primary_counted_pointers_before_3nf_threshold(jsonb)') is not null then
  d:=pg_get_functiondef('public.manual_primary_counted_pointers_before_3nf_threshold(jsonb)'::regprocedure);
  execute replace(d,'FUNCTION public.manual_primary_counted_pointers_before_3nf_threshold(',
   'FUNCTION public.manual_primary_counted_pointers(');
 end if;
end$$;

-- Extend the read-only projection, retaining all existing timing projections.
do $$declare d text;begin
 if to_regprocedure('public.manual_primary_report_before_3nf_threshold(jsonb)') is null then
  d:=pg_get_functiondef('public.manual_primary_report_projection(jsonb)'::regprocedure);
  if position('manual_primary_waiting_timing_links' in d)=0 and
   position('selectpublic.manual_primary_repeated_bo_notice_projection(public.manual_primary_report_projection_before_bo_notice(p_report))' in regexp_replace(d,'[[:space:]]','','g'))=0 then
   raise exception 'Unreviewed primary projection; stop';
  end if;
  execute replace(d,'FUNCTION public.manual_primary_report_projection(',
   'FUNCTION public.manual_primary_report_before_3nf_threshold(');
 end if;
end$$;
create or replace function public.manual_primary_report_projection(p_report jsonb)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare r jsonb; out_rows jsonb; linked integer;
begin
 r:=public.manual_primary_report_before_3nf_threshold(p_report);
 if r is null then return null;end if;
 with links as materialized(select * from public.manual_primary_3nf_threshold_links(r)),
 rows as(select (n-1)::integer idx,e from jsonb_array_elements(coalesce(r->'exceptions','[]')) with ordinality x(e,n))
 select (select count(*) from links),
 (select coalesce(jsonb_agg(case when exists(select 1 from links l where l.source_index=t.idx) then
  jsonb_set(t.e,'{customer_details}',coalesce(t.e->'customer_details','{}')||jsonb_build_object('threshold_annotations',
   coalesce(t.e#>'{customer_details,threshold_annotations}','[]')||
   (select jsonb_agg(jsonb_build_object('original_index',a.idx,'original_warning',a.e,
    'source_rows',a.e#>'{customer_details,source_rows}') order by a.idx)
    from links l join rows a on a.idx=l.warning_index where l.source_index=t.idx)))
  else t.e end order by t.idx),'[]') from rows t where not exists(select 1 from links l where l.warning_index=t.idx))
 into linked,out_rows;
 if linked=0 then return r;end if;
 return r||jsonb_build_object('exceptions',out_rows,'summary',coalesce(r->'summary','{}')||jsonb_build_object(
  'threshold_annotation_count',coalesce((r#>>'{summary,threshold_annotation_count}')::integer,0)+linked,
  'original_exception_count',coalesce((r#>>'{summary,original_exception_count}')::integer,jsonb_array_length(r->'exceptions')),
  'three_nf_threshold_projection_version',1));
end
$$;

-- Add display metadata after the existing authoritative preview has run all
-- its authorization, revision, source, monetary and duplicate-use checks.
do $$declare d text;begin
 if to_regprocedure('public.manual_primary_preview_before_3nf_threshold(uuid)') is null then
  d:=pg_get_functiondef('public.manual_primary_preview(uuid)'::regprocedure);
  if position('manual_primary_counted_pointers' in d)=0 or position('has_company_access' in d)=0 then
   raise exception 'Unreviewed preview definition; stop';
  end if;
  execute replace(d,'FUNCTION public.manual_primary_preview(',
   'FUNCTION public.manual_primary_preview_before_3nf_threshold(');
 end if;
end$$;
create or replace function public.manual_primary_preview(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p jsonb; n integer;
begin
 p:=public.manual_primary_preview_before_3nf_threshold(p_id);
 select coalesce((public.manual_primary_report_projection(result)#>>'{summary,threshold_annotation_count}')::integer,0)
 into n from public.account_recheck_jobs where id=p_id;
 return p||jsonb_build_object('threshold_annotation_count',coalesce(n,0));
end
$$;
revoke all on function public.manual_primary_3nf_threshold_links(jsonb),
 public.manual_primary_report_before_3nf_threshold(jsonb),
 public.manual_primary_report_projection(jsonb),
 public.manual_primary_preview_before_3nf_threshold(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
