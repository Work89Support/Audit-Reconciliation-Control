-- อ่านสถานะพักด้วยสิทธิ์เปิดเคสเดิม ไม่เพิ่มสิทธิ์ผู้ใช้หรือสิทธิ์จัดการพักบัญชี
begin;
set local lock_timeout='5s';
do $migration$
declare definition text; old_guard text; new_guard text;
begin
 definition:=pg_get_functiondef('public.account_review_hold_for_case(uuid)'::regprocedure);
 if strpos(definition,'case_hold_read_access_v1')>0 then return;end if;
 old_guard:=$old$if not found or not public.account_review_hold_access(e.company) then raise exception 'ไม่มีสิทธิ์เคส/บริษัท' using errcode='42501';end if;$old$;
 new_guard:=$new$-- case_hold_read_access_v1: ตรวจเฉพาะสิทธิ์อ่านเคสและบริษัทที่เปิดใช้
 if not found or auth.uid() is null
 or not coalesce(public.current_user_active(),false)
 or not coalesce(public.has_company_access(e.company),false)
 or not exists(select 1 from public.audit_companies c where c.code=e.company and c.active)
 then raise exception 'ไม่มีสิทธิ์เคส/บริษัท' using errcode='42501';end if;$new$;
 if (length(definition)-length(replace(definition,old_guard,'')))/length(old_guard)<>1 then
  raise exception 'Unexpected case hold reader definition';
 end if;
 execute replace(definition,old_guard,new_guard);
end $migration$;
notify pgrst,'reload schema';
commit;
