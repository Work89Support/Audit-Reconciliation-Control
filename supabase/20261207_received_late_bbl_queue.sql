-- Read-only early queue: preserve the existing eligibility guards, but do not
-- drain historical files when a newly received BBL batch triggers processing.
begin;
create or replace function public.pending_received_late_bbl_files(p_limit integer default 20)
returns table(id uuid,job_id uuid,file_name text,storage_path text,kind text,company text,business_date date,checksum text,size_bytes bigint)
language sql stable security definer set search_path=public,pg_temp as $queue$
 select p.* from public.pending_late_bbl_files(100) p
 join public.source_files f on f.id=p.id
 join public.mail_batches b on b.id=f.batch_id
 where p.company in('AT4','SK8')
 and (coalesce(b.received_at,f.created_at) at time zone 'Asia/Bangkok')::date
  =(now() at time zone 'Asia/Bangkok')::date
 order by coalesce(b.received_at,f.created_at),f.created_at,p.id
 limit greatest(1,least(coalesce(p_limit,20),100))
$queue$;
revoke all on function public.pending_received_late_bbl_files(integer) from public,anon,authenticated;
grant execute on function public.pending_received_late_bbl_files(integer) to service_role;
notify pgrst,'reload schema';
commit;
