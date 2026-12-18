-- Add only 3NF metadata and intake hooks. No run/result/case/permission writes.
begin;
set local lock_timeout='5s';
alter table public.audit_companies add column if not exists effective_from date;
insert into public.audit_companies(code,display_name,sort_order,active,effective_from)
values('3NF','3NF',100,true,date '2026-12-17') on conflict(code) do nothing;
-- The company starts with its first supplied business day. Do not create
-- missing-file checklist rows for periods before it joined the system.
do $$declare definition text;begin
 definition:=pg_get_viewdef('public.v_daily_company_checklist'::regclass,true);
 if strpos(definition,'c.effective_from')=0 then
  if strpos(definition,'WHERE c.active')=0 then raise exception 'Company grid anchor changed';end if;
  definition:=replace(definition,'WHERE c.active',
   'WHERE c.active AND (c.effective_from IS NULL OR d.business_date >= c.effective_from)');
  execute 'create or replace view public.v_daily_company_checklist with (security_invoker=true) as '||definition;
 end if;
end$$;
insert into public.audit_company_file_rules(company,business_system,expected_bo_files,
 registered_stm_accounts,registered_pm_files,pm_providers,registry_source)
values('3NF','AMB',2,1,3,array['AUTOPEER','ASKMEPAY'],'user-confirmed-3nf-amb-20261218')
on conflict(company) do nothing;

create or replace function public.normalize_3nf_amb_mail() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if coalesce(new.subject,'')~*'(^|[^A-Z0-9])3NF([^A-Z0-9]|$)' then
  new.company:='3NF';new.business_system:='AMB';
 end if;
 return new;
end$$;
create or replace function public.normalize_3nf_amb_file() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare parent_company text;
begin
 select company into parent_company from public.mail_batches where id=new.batch_id;
 if new.file_name~*'(^|[^A-Z0-9])3NF([^A-Z0-9]|$)' or parent_company='3NF' then
  new.company:='3NF';
  -- Keep explicit evidence/exclusion choices, including later user edits.
  if new.kind='doc_clarify' then return new;end if;
  if new.file_name~*'\.pdf$' and public.audit_is_bank_statement_pdf(new.file_name) then new.kind:='stm_pdf';
  elsif new.file_name~*'\.(xlsx|xlsm|xls|csv)$' then
   if new.file_name~*'(^|[^A-Z0-9])BO([^A-Z0-9]|$)' then new.kind:='bo_main';
   elsif new.file_name~*'AUTOPEER|THPAY|ASKMEPAY' then new.kind:='pm_statement';end if;
  end if;
 end if;
 return new;
end$$;
drop trigger if exists zz_mail_batches_3nf_amb on public.mail_batches;
create trigger zz_mail_batches_3nf_amb before insert or update on public.mail_batches
for each row execute function public.normalize_3nf_amb_mail();
drop trigger if exists zz_source_files_3nf_amb on public.source_files;
create trigger zz_source_files_3nf_amb before insert or update of file_name,kind,batch_id,company on public.source_files
for each row execute function public.normalize_3nf_amb_file();

-- Relink existing stored receipts; unique Gmail/file identities are unchanged.
update public.mail_batches set company='3NF',business_system='AMB'
where subject~*'(^|[^A-Z0-9])3NF([^A-Z0-9]|$)'
and (company is distinct from '3NF' or business_system is distinct from 'AMB');
update public.source_files f set company='3NF',kind=f.kind
from public.mail_batches b where b.id=f.batch_id and b.company='3NF'
and (f.company is distinct from '3NF' or f.kind='unknown');
commit;
