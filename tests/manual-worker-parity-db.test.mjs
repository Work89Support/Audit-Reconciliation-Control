import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=await PGlite.create();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await db.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create schema storage;
create function auth.role() returns text language sql stable as $$select current_setting('test.role',true)$$;
create table daily_recon_jobs(id uuid primary key,company text,business_date date,status text,last_run_id uuid,is_archived boolean default false,
 claimed_at timestamptz,claimed_by text,attempt_count integer default 0,last_error text,updated_at timestamptz default now(),rerun_requested_at timestamptz,completed_at timestamptz);
create table recon_runs(id uuid,summary jsonb,created_at timestamptz);
create table source_files(id uuid primary key,company text,kind text,storage_path text,parsed boolean,row_count integer,parsed_at timestamptz,parse_error text);
create table storage.objects(bucket_id text,name text);
create table exceptions(id uuid primary key,company text,status text,detail text);
create table account_recheck_jobs(id uuid primary key,company text,business_date date,status text,revision integer,lease_expires_at timestamptz,
 selected_file_ids uuid[],snapshot jsonb,result jsonb,error text,updated_at timestamptz,worker_execution_id text,account text,direction text);
create table manual_primary_results(id uuid primary key,company text,business_date date,base_run_id uuid,recheck_id uuid,accepted_at timestamptz,report jsonb,source_stamp jsonb);
create table manual_primary_case_sets(primary_id uuid,company text,business_date date);
create table audit_log(actor text,action text,entity text,target text,company text,detail text,meta jsonb);
create function effective_audit_source_files(c text,d date) returns jsonb language sql stable as $$select coalesce(jsonb_agg(to_jsonb(f)||jsonb_build_object('physical_source_file_id',f.id,'excluded',false) order by id),'[]') from source_files f where company=c$$;
create function account_recheck_snapshot(c text,d date) returns jsonb language sql stable as $$select jsonb_build_object('files',effective_audit_source_files(c,d),'job',(select to_jsonb(j) from daily_recon_jobs j where company=c and business_date=d),'cases',(select jsonb_agg(to_jsonb(e)order by id) from exceptions e where company=c))$$;
create function manual_primary_report_projection(v jsonb) returns jsonb language sql immutable as $$select v$$;
create function manual_primary_sources_intact(s jsonb,f jsonb) returns boolean language sql stable as $$select coalesce(current_setting('test.intact',true),'true')<>'false'$$;
create function worker_primary_scope_protected(c text,d date) returns boolean language sql stable as $$select exists(select 1 from manual_primary_case_sets where company=c and business_date=d)$$;
create function account_recheck_worker_envelope(q account_recheck_jobs) returns jsonb language sql as $$select to_jsonb(q)$$;
create function worker_failure_context(text,date) returns jsonb language sql stable as $$select '{}'::jsonb$$;
select set_config('test.role','service_role',false);
insert into daily_recon_jobs(id,company,business_date,status,last_run_id)values('${id(1)}','3NF','2026-01-02','completed','${id(2)}');
insert into source_files values('${id(3)}','3NF','pm_statement','test.xlsx',false,null,null,null),('${id(4)}','OTHER','pm_statement','other.xlsx',false,null,null,null);
insert into storage.objects values('audit-files','test.xlsx'),('audit-files','other.xlsx');
insert into exceptions values('${id(20)}','3NF','closed','immutable closed-case fixture');
insert into account_recheck_jobs(id,company,business_date,status,revision,lease_expires_at,selected_file_ids,worker_execution_id,account,direction)
values('${id(5)}','3NF','2026-01-02','running',2,now()+interval '30 minutes',array['${id(3)}'::uuid],'synthetic','ALL','all');`);
const base=fs.readFileSync('supabase/20261012_account_recheck.sql','utf8');
await db.exec(base.slice(base.indexOf('create function public.finish_account_recheck('),base.indexOf('revoke all on function public.claim_account_recheck')));
const compact=fs.readFileSync('supabase/20261017_manual_parse_failure_receipts.sql','utf8');
await db.exec(compact.slice(0,compact.indexOf('do $$declare'))+'commit;');
await db.exec(fs.readFileSync('supabase/20261009_single_recon_worker.sql','utf8'));
const patch=fs.readFileSync('supabase/20261222_manual_primary_worker_parity.sql','utf8');
await db.exec(patch);await db.exec(patch);
const receipt={id:id(3),parsed:true,row_count:7,parse_error:null,parser_version:'synthetic'};
const result={quality:'passed',company:'3NF',business_date:'2026-01-02',account:'ALL',direction:'all',matched:0,stm_count:7,bo_count:0,exceptions:[],match_evidence:[],source_files:[receipt]};
const reset=async()=>db.exec(`update source_files set parsed=false,row_count=null,parsed_at=null,parse_error=null where id='${id(3)}';
update account_recheck_jobs set status='running',revision=2,lease_expires_at=now()+interval '30 minutes',snapshot=account_recheck_snapshot(company,business_date)||jsonb_build_object('effective_files',effective_audit_source_files(company,business_date)) where id='${id(5)}';`);
const finish=payload=>db.query('select finish_account_recheck_compact($1,2,$2,null) result',[id(5),payload]);
const source=async()=>(await db.query('select * from source_files where id=$1',[id(3)])).rows[0];
await reset();
await db.exec("select set_config('test.role','authenticated',false)");
await assert.rejects(finish(result),/Worker only/);assert.equal((await source()).parsed,false);
await db.exec("select set_config('test.role','service_role',false)");
const passed=(await finish(result)).rows[0].result;
assert.equal(passed.status,'ready');assert.equal((await source()).parsed,true);assert.equal((await source()).row_count,7);
assert.equal((await db.query('select snapshot=(account_recheck_snapshot(company,business_date)||jsonb_build_object(\'effective_files\',effective_audit_source_files(company,business_date))) ok from account_recheck_jobs')).rows[0].ok,true,'housekeeping rebases only the successful current snapshot');
await assert.rejects(finish(result),/revision|หมดเวลา/,'replay cannot create another receipt');
assert.equal((await db.query("select count(*) n from audit_log where action='account_recheck_parse_succeeded'")).rows[0].n,1);
for(const files of [[{...receipt,id:id(4)}],[receipt,receipt],[],[{...receipt,parsed:false}],[{...receipt,parse_error:'unread rows'}],[{...receipt,row_count:-1}],[{...receipt,parser_version:''}]]){
 await reset();await assert.rejects(finish({...result,source_files:files}),/scope|receipt/i);assert.equal((await source()).parsed,false,'invalid receipt rolls back the ready result and source changes');
}
await reset();await db.exec(`delete from storage.objects where name='test.xlsx'`);
await assert.rejects(finish(result),/stored file is missing/);assert.equal((await source()).parsed,false);
await db.exec("insert into storage.objects values('audit-files','test.xlsx')");
await reset();await db.exec("update source_files set parse_error='changed after snapshot' where company='3NF'");
assert.equal((await finish(result)).rows[0].result.status,'stale');assert.equal((await source()).parsed,false,'stale source never gets success flags');
await reset();await db.exec("update account_recheck_jobs set lease_expires_at=now()-interval '1 minute'");
await assert.rejects(finish(result),/หมดเวลา/);assert.equal((await source()).parsed,false);
await reset();await db.query('select finish_account_recheck_compact($1,2,$2,\'synthetic failure\')',[id(5),result]);
assert.equal((await source()).parsed,false,'failed Quality Gate retains failure-only behavior');
await reset();await finish(result);
await db.exec(`update account_recheck_jobs set status='confirmed' where id='${id(5)}';
insert into manual_primary_results values('${id(6)}','3NF','2026-01-02','${id(2)}','${id(5)}',now(),'${JSON.stringify(result)}','[]');
insert into manual_primary_case_sets values('${id(6)}','3NF','2026-01-02');
update daily_recon_jobs set status='queued',rerun_requested_at=now() where id='${id(1)}';`);
const job=async()=>(await db.query('select * from daily_recon_jobs where id=$1',[id(1)])).rows[0];
assert.equal((await job()).status,'completed');assert.equal((await job()).rerun_requested_at,null,'accepted primary cannot be silently queued again');
await assert.rejects(db.query('update daily_recon_jobs set last_run_id=$1 where id=$2',[id(99),id(1)]),/automatic head replacement blocked/);
await db.exec("select set_config('test.intact','false',false)");
await db.exec(`update daily_recon_jobs set status='queued' where id='${id(1)}'`);
assert.equal((await job()).status,'needs_review','changed accepted bytes require review');
assert.equal((await job()).last_run_id,id(2));
// The claim filter must skip protected scopes even when their legacy head was
// already replaced before deployment; unrelated queued jobs still proceed.
await db.exec(`alter table daily_recon_jobs disable trigger z_guard_confirmed_manual_primary_job;
update daily_recon_jobs set status='queued' where id='${id(1)}';
alter table daily_recon_jobs enable trigger z_guard_confirmed_manual_primary_job;
insert into daily_recon_jobs(id,company,business_date,status)values('${id(7)}','OTHER','2026-01-02','queued');`);
const claimed=(await db.query("select company from claim_daily_recon_jobs('synthetic',5)")).rows;
assert.deepEqual(claimed,[{company:'OTHER'}]);assert.equal((await job()).status,'queued');
assert.equal((await db.query("select parsed from source_files where company='OTHER'")).rows[0].parsed,false);
assert.deepEqual((await db.query('select status,detail from exceptions')).rows,[{status:'closed',detail:'immutable closed-case fixture'}]);
for(const name of ['persist_account_recheck_success_receipts(uuid)','guard_confirmed_manual_primary_job()']){
 assert.equal((await db.query("select has_function_privilege('authenticated',$1,'execute') allowed",[name])).rows[0].allowed,false);
}
await db.close();
console.log('PASS manual/auto parity: leased successful parse receipts only, exact physical scope, stale/error/replay guards, accepted head and closed cases preserved, other queue proceeds.');
