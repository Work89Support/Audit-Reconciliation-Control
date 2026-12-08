import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=await PGlite.create();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await db.exec(`create role anon;create role authenticated;
create schema storage;
create function current_user_active() returns boolean language sql as $$select true$$;
create function has_company_access(c text) returns boolean language sql as $$select c='AT4'$$;
create table exceptions(id uuid primary key,company text,business_date date,run_id uuid,superseded_by_exception_id uuid,account text,direction text,currency text,ex_type text,system_amount numeric,bank_amount numeric,bo_raw text,stm_raw text,customer_details jsonb default '{}');
create table daily_recon_jobs(company text,business_date date,is_archived boolean,status text,last_run_id uuid);
create table recon_runs(id uuid primary key,summary jsonb,file_ids uuid[]);
create table source_files(id uuid primary key,company text,file_name text,parsed boolean,parse_error text,kind text,storage_path text);
create table storage.objects(name text,bucket_id text);
create table manual_primary_results(id uuid primary key,company text,business_date date,recheck_id uuid,base_run_id uuid,report jsonb,source_stamp jsonb,accepted_at timestamptz);
create table manual_primary_case_items(primary_id uuid,exception_id uuid);
create table account_recheck_jobs(id uuid,status text,result jsonb,account text,direction text);
create function manual_primary_report_projection(v jsonb) returns jsonb language sql immutable as $$select v$$;
create function effective_audit_source_files(text,date) returns jsonb language sql stable as $$select current_setting('test.sources')::jsonb$$;
create function manual_primary_sources(v jsonb) returns jsonb language sql immutable as $$select v$$;
create function manual_primary_sources_intact(stamp jsonb,files jsonb) returns boolean language sql immutable as $$select files @> stamp$$;
create function primary_case_is_current(p uuid) returns boolean language sql stable as $$
 select exists(select 1 from exceptions e join manual_primary_case_items i on i.exception_id=e.id
 join manual_primary_results v on v.id=i.primary_id where e.id=p and v.id=(select n.id from manual_primary_results n
 where n.company=e.company and n.business_date=e.business_date order by accepted_at desc,id desc limit 1))$$;`);

await db.exec(`alter table exceptions add column status text default 'open',add column manual_pair_id uuid,add column late_bbl_source_file_id uuid;
alter table daily_recon_jobs add column error_count integer default 0,add column rerun_requested_at timestamptz;
alter table recon_runs add column company text,add column business_date date;
alter table source_files add column batch_id uuid,add column row_count integer,add column checksum text,add column size_bytes bigint,add column mime_type text;
alter table account_recheck_jobs add column company text,add column business_date date;
create table mail_batches(id uuid primary key,company text,business_date date);
create table source_file_ocr(source_file_id uuid primary key,rows jsonb,extracted_text text);
create table manual_case_pairs(id uuid,stm_case_id uuid,status text);
create table late_bbl_review_items(source_file_id uuid,source_row integer,exception_id uuid,company text,business_date date,checksum text,evidence jsonb);
create table late_bbl_resolution_batches(source_file_id uuid,company text,business_date date,outcome text,parsed_rows integer);
create table late_bbl_resolution_items(source_file_id uuid,source_row integer);
create table audit_source_revisions(source_file_id uuid,revision integer,excluded boolean,replacement_file_id uuid,kind text,company text,business_date date);
create table audit_run_holds(company text,business_date date,paused boolean);
create table reviewed_pdf_recoveries(source_file_id uuid,company text,business_date date,status text,superseded_at timestamptz);
create function audit_source_scope_managed(text,date) returns boolean language sql stable as $$select false$$;`);
const fp=fs.readFileSync('supabase/20261206_late_bbl_review_cases.sql','utf8');
await db.exec(fp.slice(fp.indexOf('create or replace function public.late_bbl_review_fingerprint'),fp.indexOf('revoke all on function public.late_bbl_review_fingerprint')));
const prior=fs.readFileSync('supabase/20261025_manual_pair_latest_primary_lineage.sql','utf8');
await db.exec(prior.slice(0,prior.indexOf('do $patch$'))+'commit;');
const migration=fs.readFileSync('supabase/20261208_late_bbl_manual_pair_readiness.sql','utf8');
assert.doesNotMatch(migration,/\b(update|insert into|delete from)\s+public\.(exceptions|recon_runs|daily_recon_jobs|source_files|late_bbl_review_items)\b/i);
await db.exec(migration);await db.exec(migration);
await db.exec("select set_config('test.sources','[]',false)");
const run=id(1),boFile=id(2),lateFile=id(3),caseId=id(4),batch=id(5),boCase=id(6);
const row={bank:'BBL',company:'AT4',date:'2026-12-07',account:'6517248040',direction:'deposit',amount:100,noTime:true,rowNo:16,raw:'synthetic BBL source row'};
const summary={source_parser_completion:true,bo_first:{complete:false,required:[{company:'AT4',identity:'6517248040',direction:'deposit',rows:1,source_files:['BO.xlsx']}],received:[]}};
await db.query("insert into recon_runs values($1,$2,$3,'AT4','2026-12-07')",[run,summary,[boFile]]);
await db.query("insert into daily_recon_jobs(company,business_date,is_archived,status,last_run_id) values('AT4','2026-12-07',false,'completed',$1)",[run]);
await db.query("insert into mail_batches values($1,'AT4','2026-12-07')",[batch]);
await db.query("insert into source_files(id,company,file_name,parsed,kind,storage_path,batch_id,row_count) values($1,'AT4','BO.xlsx',true,'bo_main','bo.xlsx',$3,1),($2,'AT4','AT4_STM_BBL.pdf',true,'stm_pdf','late.pdf',$3,1)",[boFile,lateFile,batch]);
await db.query("insert into source_file_ocr values($1,$2,'synthetic')",[lateFile,[row]]);
await db.exec("insert into storage.objects values('bo.xlsx','audit-files'),('late.pdf','audit-files')");
await db.query("insert into late_bbl_resolution_batches values($1,'AT4','2026-12-07','review',1)",[lateFile]);
await db.query("insert into exceptions(id,company,business_date,run_id,account,direction,currency,ex_type,bank_amount,stm_raw,late_bbl_source_file_id,customer_details) values($1,'AT4','2026-12-07',$2,'6517248040','ฝาก','THB','missing_bo',100,$3,$4::uuid,jsonb_build_object('source_rows',jsonb_build_object('stm',jsonb_build_object('fileId',($4::uuid)::text,'row',16)),'late_bbl_source_fingerprint',late_bbl_review_fingerprint($4::uuid)))",[caseId,run,row.raw,lateFile]);
await db.query("insert into late_bbl_review_items select $1,16,$2,'AT4','2026-12-07',late_bbl_review_fingerprint($1),$3",[lateFile,caseId,row]);
await db.query("insert into exceptions(id,company,business_date,run_id,account,direction,currency,ex_type,system_amount,bo_raw,customer_details) values($1,'AT4','2026-12-07',$2,'6517248040','ฝาก','THB','missing_stm',100,'synthetic BO',$3)",[boCase,run,{source_rows:{bo:{fileId:boFile,row:1}}}]);
const ready=async(c=caseId,side='STM')=>(await db.query('select manual_pair_scoped_source_ready($1,$2) ready',[c,side])).rows[0].ready;
assert.equal(await ready(),true,'intact registered late row is reviewable');
assert.equal(await ready(boCase,'BO'),true,'BO still requires original scoped coverage');
await db.query("insert into manual_case_pairs values($1,$2,'pending')",[id(20),caseId]);
await db.query("update exceptions set status='pair_pending',manual_pair_id=$1 where id=$2",[id(20),caseId]);
assert.equal(await ready(),true,'same reserved STM must pass the second validation inside atomic approval');
await db.exec("update manual_case_pairs set status='approved'");assert.equal(await ready(),false,'a decided reservation cannot be reused');
await db.exec("update manual_case_pairs set status='pending',stm_case_id='00000000-0000-4000-8000-000000000099'");assert.equal(await ready(),false,'unrelated reservation cannot validate this row');
await db.exec("update exceptions set status='open',manual_pair_id=null;delete from manual_case_pairs");
assert.equal(await ready(caseId,'BO'),false,'late evidence cannot stand in for BO');
const checks=[
 ["update exceptions set bank_amount=101 where ex_type='missing_bo'","update exceptions set bank_amount=100 where ex_type='missing_bo'"],
 ["update exceptions set status='closed' where ex_type='missing_bo'","update exceptions set status='open' where ex_type='missing_bo'"],
 ["update exceptions set account='999' where ex_type='missing_bo'","update exceptions set account='6517248040' where ex_type='missing_bo'"],
 ["update exceptions set stm_raw='changed' where ex_type='missing_bo'","update exceptions set stm_raw='synthetic BBL source row' where ex_type='missing_bo'"],
 ["update source_files set parsed=false where kind='stm_pdf'","update source_files set parsed=true"],
 ["delete from storage.objects where name='late.pdf'","insert into storage.objects values('late.pdf','audit-files')"],
 ["update late_bbl_review_items set checksum='changed'","update late_bbl_review_items set checksum=late_bbl_review_fingerprint(source_file_id)"],
 ["update source_file_ocr set extracted_text='changed'","update source_file_ocr set extracted_text='synthetic'"],
 ["update daily_recon_jobs set status='running'","update daily_recon_jobs set status='completed'"],
 ["update daily_recon_jobs set error_count=1","update daily_recon_jobs set error_count=0"],
 ["update daily_recon_jobs set rerun_requested_at=now()","update daily_recon_jobs set rerun_requested_at=null"],
 ["insert into audit_run_holds values('AT4','2026-12-07',true)","delete from audit_run_holds"],
 ["insert into account_recheck_jobs(company,business_date,status) values('AT4','2026-12-07','queued')","delete from account_recheck_jobs"],
 ["insert into audit_source_revisions(source_file_id,revision,excluded) select id,1,true from source_files where kind='stm_pdf'","delete from audit_source_revisions"],
 ["insert into late_bbl_resolution_items select id,16 from source_files where kind='stm_pdf'","delete from late_bbl_resolution_items"],
 ["update exceptions set company='SK8' where ex_type='missing_bo'","update exceptions set company='AT4' where ex_type='missing_bo'"],
];
for(const [bad,restore] of checks){await db.exec(bad);assert.equal(await ready(),false,bad);await db.exec(restore);assert.equal(await ready(),true,restore);}
assert.equal((await db.query("select has_function_privilege('authenticated','manual_pair_late_bbl_source_ready(uuid)','execute') allowed")).rows[0].allowed,false);
assert.equal((await db.query("select summary#>>'{bo_first,complete}' complete from recon_runs")).rows[0].complete,'false','does not pretend original run was complete');
await db.close();console.log('PASS late BBL manual-pair readiness: intact registered row only; source, lineage, amount, storage, revision, hold, running, role and already-closed guards retained. Synthetic PostgreSQL.');
