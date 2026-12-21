-- Explicit opt-in: retain waiting BO evidence in the report without making cases.
-- Existing primary versions and the legacy acceptance path keep their semantics.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

alter table public.manual_primary_results add column if not exists retain_waiting_without_cases boolean not null default false;

create or replace function public.manual_primary_waiting_preview(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p jsonb; n integer;
begin
 -- All role, source, scope, quality and duplicate-row checks remain authoritative.
 p:=public.manual_primary_preview(p_id);
 if p->>'waiting_bo_count' is null then raise exception 'Waiting count preview is not installed';end if;
 n:=(p->>'waiting_bo_count')::integer;
 return jsonb_set(p,'{after,exception_count}',to_jsonb((p#>>'{after,exception_count}')::integer-n))
 ||jsonb_build_object('retain_waiting_without_cases',true,'waiting_retained_count',n,
 'token',md5((p->>'token')||':retain-waiting-without-cases-v1'));
end $$;

-- Preserve the complete installed preview and reader chains, including future
-- source projections. Only the explicit version flag changes materialization.
do $copy$ declare d text; begin
 if to_regprocedure('public.manual_primary_cases_preview_before_waiting_retained(uuid)') is null then
  d:=pg_get_functiondef('public.manual_primary_cases_preview(uuid)'::regprocedure);
  execute replace(d,'FUNCTION public.manual_primary_cases_preview(','FUNCTION public.manual_primary_cases_preview_before_waiting_retained(');
 end if;
 if to_regprocedure('public.read_manual_primary_case_set_before_waiting_retained(uuid)') is null then
  d:=pg_get_functiondef('public.read_manual_primary_case_set(uuid)'::regprocedure);
  execute replace(d,'FUNCTION public.read_manual_primary_case_set(','FUNCTION public.read_manual_primary_case_set_before_waiting_retained(');
 end if;
end $copy$;

create or replace function public.manual_primary_cases_preview(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p jsonb; v public.manual_primary_results; n integer;
begin
 p:=public.manual_primary_cases_preview_before_waiting_retained(p_id);
 select * into strict v from public.manual_primary_results where id=p_id;
 if not v.retain_waiting_without_cases then return p;end if;
 n:=jsonb_array_length(coalesce(v.report#>'{summary,waiting_bo}','[]'));
 return p||jsonb_build_object('case_count',jsonb_array_length(coalesce(v.report->'exceptions','[]')),
 'retain_waiting_without_cases',true,'waiting_retained_count',n,
 'token',md5((p->>'token')||':retain-waiting-without-cases-v1'));
end $$;

do $patch$ declare d text; a text; b text; begin
 d:=pg_get_functiondef('public.activate_manual_primary_cases(uuid,text,text,boolean)'::regprocedure);
 if position('manual-primary-waiting-retained-v1' in d)>0 then return;end if;
 a:=$old$union all select 'waiting',(ordinality-1)::integer,value from jsonb_array_elements(coalesce(v.report->'summary'->'waiting_bo','[]')) with ordinality$old$;
 b:=a||E'\n where not v.retain_waiting_without_cases -- manual-primary-waiting-retained-v1';
 if (length(d)-length(replace(d,a,'')))<>length(a)
 or position('public.manual_primary_cases_preview(p_id)' in d)=0
 or position('manual-primary-exact-case-reuse-v2' in d)=0
 or position('จำนวนเคสไม่ตรงผลล่าสุด' in d)=0
 or position('update public.exceptions' in lower(d))>0
 then raise exception 'Unexpected activation definition; preserve installed guards';end if;
 execute replace(d,a,b);
end $patch$;

create or replace function public.read_manual_primary_case_set(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p jsonb; v public.manual_primary_results;
begin
 p:=public.read_manual_primary_case_set_before_waiting_retained(p_id);
 if p is null then return null;end if;
 select * into strict v from public.manual_primary_results where id=p_id;
 if not v.retain_waiting_without_cases then return p;end if;
 return p||jsonb_build_object('retain_waiting_without_cases',true,
 'waiting_retained_count',jsonb_array_length(coalesce(v.report#>'{summary,waiting_bo}','[]')));
end $$;

create or replace function public.accept_manual_primary_waiting_retained(p_id uuid,p_token text,p_reason text,p_reviewed boolean) returns jsonb
language plpgsql security definer set search_path=public,pg_temp
set statement_timeout='120s' set lock_timeout='5s' as $$
declare base jsonb; accepted jsonb; v public.manual_primary_results; p jsonb; activated jsonb; n integer;
begin
 base:=public.manual_primary_preview(p_id);
 -- A token from the legacy 36-case preview cannot confirm the 10-case option.
 if not coalesce((base->>'already_applied')::boolean,false)
 and p_token is distinct from md5((base->>'token')||':retain-waiting-without-cases-v1')
 then raise exception 'ผลหลักหรือรูปแบบชุดเคสเปลี่ยน ต้องเปิดทบทวนใหม่';end if;
 -- This existing function owns the actor/day/recheck locks, checks again under
 -- lock, and preserves all current report/source projections and audit guards.
 accepted:=public.accept_manual_primary(p_id,base->>'token',p_reason,p_reviewed);
 select * into strict v from public.manual_primary_results where id=(accepted->>'id')::uuid for update;
 if coalesce((accepted->>'replayed')::boolean,false) then
  if not v.retain_waiting_without_cases then raise exception 'ผลนี้ยืนยันด้วยรูปแบบเดิมแล้ว ห้ามเปลี่ยนประวัติ';end if;
 else
  update public.manual_primary_results set retain_waiting_without_cases=true where id=v.id;
 end if;
 p:=public.manual_primary_cases_preview(v.id);
 activated:=public.activate_manual_primary_cases(v.id,p->>'token',p_reason,p_reviewed);
 n:=(p->>'waiting_retained_count')::integer;
 if not coalesce((accepted->>'replayed')::boolean,false) then
  insert into public.audit_log(actor,action,entity,target,company,detail,meta)
  values(auth.uid()::text,'manual_primary_waiting_retained','manual_primary_results',v.id::text,v.company,trim(p_reason),
  jsonb_build_object('case_count',activated->'case_count','waiting_retained_count',n,'waiting_cases_created',0,'cases_closed',0,'source_amounts_changed',0));
 end if;
 return accepted||jsonb_build_object('cases_ready',true,'retain_waiting_without_cases',true,
 'case_set',activated||jsonb_build_object('retain_waiting_without_cases',true,'waiting_retained_count',n));
end $$;

revoke all on function public.manual_primary_cases_preview_before_waiting_retained(uuid),public.read_manual_primary_case_set_before_waiting_retained(uuid) from public,anon,authenticated;
revoke all on function public.manual_primary_waiting_preview(uuid),public.accept_manual_primary_waiting_retained(uuid,text,text,boolean) from public,anon;
grant execute on function public.manual_primary_waiting_preview(uuid),public.accept_manual_primary_waiting_retained(uuid,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
