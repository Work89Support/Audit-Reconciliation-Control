process.on('uncaughtException',e=>{console.error(e.message,e.where||'');process.exit(1);});
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);const db=new PGlite();
const fixture=fs.readFileSync('tests/manual-source-addition-db.test.mjs','utf8');await db.exec(fixture.split('await db.exec(`')[1].split('`);')[0]);
for(const f of ['20261012_account_recheck.sql','20261012_file_run_management.sql','20261013_manual_run_readiness.sql'])await db.exec(fs.readFileSync('supabase/'+f,'utf8'));
await db.exec(`create table manual_primary_results(id uuid primary key,company text,business_date date);
create table audit_run_preflight_drafts(id uuid primary key,company text,business_date date);
alter table recon_runs add column file_ids uuid[];
alter table daily_recon_jobs add column claimed_at timestamptz,add column claimed_by text,add column updated_at timestamptz default now();
create function audit_source_file_effectively_parsed(p_file_id uuid) returns boolean language sql security definer as $$select coalesce(source_file.parsed, false) from source_files source_file where source_file.id=p_file_id$$;`);
await db.exec(fs.readFileSync('supabase/20261128_prerun_duplicate_file_selection.sql','utf8'));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await db.query('insert into auth.users values($1)',[id(1)]);
const companies=['3XB','AT4','FR8','MC8','MR9','PS8','SK8','UFABET7M','UR9'];
async function actor(role='admin',scope=companies){await db.exec('reset role');await db.query("select set_config('test.actor',$1,false),set_config('test.role',$2,false),set_config('test.companies',$3,false),set_config('test.active','true',false),set_config('test.api_role','authenticated',false)",[id(1),role,scope.join(',')]);await db.exec('set role authenticated');}
async function setup(n,c){await db.exec('reset role');await db.query('insert into audit_companies values($1,true) on conflict do nothing',[c]);
 await db.query("insert into mail_batches(id,company,business_date) values($1,$2,'2026-12-07'),($3,$2,'2026-12-06')",[id(n),c,id(n+1)]);
 const oldName=c+'_STM_SCB_TEST_DW_2026-12-06.pdf',newName=c+'_STM_SCB_TEST_DW_2026-12-07.pdf';
 await db.query("insert into source_files(id,batch_id,company,file_name,kind,storage_path,size_bytes,parsed) values($1,$2,$3,$4,'stm_pdf',$5,4,false),($6,$7,$3,$4,'stm_pdf',$8,4,true),($9,$2,$3,$10,'stm_pdf',$11,5,false)",[id(n+2),id(n),c,oldName,c+'/'+n+'/wrong',id(n+3),id(n+1),c+'/'+n+'/keeper',id(n+4),newName,c+'/'+n+'/current']);
 await db.query("insert into storage.objects values('audit-files',$1,$2,'{\"size\":4,\"eTag\":\"same-old\"}',now()),('audit-files',$3,$2,'{\"size\":4,\"eTag\":\"same-old\"}',now()),('audit-files',$4,$2,'{\"size\":5,\"eTag\":\"new-day\"}',now())",[c+'/'+n+'/wrong',id(1),c+'/'+n+'/keeper',c+'/'+n+'/current']);
 await db.query("insert into recon_runs(id,company,business_date,summary,file_ids) values($1,$2,'2026-12-06','{}',$3)",[id(n+5),c,[id(n+3)]]);
 await db.query("insert into daily_recon_jobs(id,company,business_date,status,last_run_id) values($1,$2,'2026-12-07','queued',null),($3,$2,'2026-12-06','completed',$4)",[id(n+6),c,id(n+7),id(n+5)]);
 await db.query("insert into exceptions(id,company,business_date,status,system_amount) values($1,$2,'2026-12-06','closed',987.65)",[id(n+8),c]);
}
const reason='Wrong header day; retain previous day evidence only';
const correct=(n,c)=>db.query("select to_jsonb(correct_audit_source($1,1,$2,$3,'2026-12-07','doc_clarify',null,false,$4)) r",[id(n+2),c+'_STM_SCB_TEST_DW_2026-12-06.pdf',c,reason]);
const release=n=>db.query('select release_verified_wrong_day_duplicate($1,2,1) r',[id(n+2)]);
const protectedState=async()=>JSON.stringify((await db.query(`select
 (select jsonb_agg(to_jsonb(f) order by id) from source_files f) files,
 (select jsonb_agg(to_jsonb(r) order by id) from recon_runs r) runs,
 (select jsonb_agg(to_jsonb(e) order by id) from exceptions e) cases,
 (select jsonb_agg(to_jsonb(j) order by id) from daily_recon_jobs j where business_date='2026-12-06') prior_jobs`)).rows);
// Reproduce the real lifecycle using the previous migration: a safe wrong-day
// copy is quarantined but the old same-day rule leaves its scope paused.
await setup(100,'PS8');await actor();assert.equal((await correct(100,'PS8')).rows[0].r.pre_run_duplicate,false);
await db.exec('reset role');await db.query("update daily_recon_jobs set status='needs_review' where id=$1",[id(106)]);await db.query("update source_files set size_bytes=5 where id=any($1::uuid[])",[[id(102),id(103)]]);const before=await protectedState();const priorRevision=(await db.query('select to_jsonb(r) r from audit_source_revisions r where source_file_id=$1',[id(102)])).rows[0].r;
const migration=fs.readFileSync('supabase/20261208_verified_wrong_day_duplicate.sql','utf8');await db.exec(migration);await db.exec(migration);
assert.equal((await db.query('select audit_wrong_day_duplicate_keeper($1) k',[id(102)])).rows[0].k,id(103));
await assert.rejects(db.query('select release_verified_wrong_day_duplicate($1,999,1)',[id(102)]),/Scope changed/);
await db.exec('set role authenticated');await assert.rejects(release(100),/permission denied/);await db.exec('reset role');
const fixed=(await release(100)).rows[0].r;assert.equal(fixed.reused,false);assert.equal(fixed.revision,3);assert.equal(fixed.duplicate_of,id(103));
assert.equal(await protectedState(),before,'raw sources, previous jobs/results and closed cases unchanged');
assert.deepEqual((await db.query('select to_jsonb(r) r from audit_source_revisions r where source_file_id=$1 and revision=2',[id(102)])).rows[0].r,priorRevision,'old revision retained');
assert.equal((await db.query("select paused from audit_run_holds where company='PS8'")).rows[0].paused,false);
assert.equal((await db.query('select status from daily_recon_jobs where id=$1',[id(106)])).rows[0].status,'queued');
assert.equal((await release(100)).rows[0].r.reused,true);await db.query("update daily_recon_jobs set status='running',attempt_count=1 where id=$1",[id(106)]);
assert.equal((await release(100)).rows[0].r.status,'running','retry must not requeue an already started day');
assert.equal((await db.query("select count(*)::int n from audit_log where action='release_verified_wrong_day_duplicate'")).rows[0].n,1);
assert.equal((await db.query('select count(*)::int n from audit_source_revisions where source_file_id=$1',[id(102)])).rows[0].n,2);
// Future selections for all companies stay in the normal queue only after the
// previous accepted result AND a separate current-day statement are proven.
for(const [i,c] of companies.filter(c=>c!=='PS8').entries()){const n=200+i*20;await setup(n,c);await actor();const r=(await correct(n,c)).rows[0].r;assert.equal(r.pre_run_duplicate,true);assert.equal(r.duplicate_of,id(n+3));await db.exec('reset role');assert.equal((await db.query('select status from daily_recon_jobs where id=$1',[id(n+6)])).rows[0].status,'queued');}
// Missing bytes, context, replacement, company scope or an already worked day
// must all keep the original pause behavior.
const changes=[
 "update storage.objects set metadata='{\"size\":8,\"eTag\":\"same-old\"}' where name=$1||'/keeper'",
 "update source_files set parse_error='incomplete' where storage_path=$1||'/keeper'",
 "update storage.objects set metadata='{}' where name=$1||'/keeper'",
 "update storage.objects set metadata='{\"size\":4,\"eTag\":\"different\"}' where name=$1||'/keeper'",
 "update source_files set parsed=false where storage_path=$1||'/keeper'",
 "update recon_runs set file_ids='{}' where company=$2",
 "update daily_recon_jobs set status='needs_review' where company=$2 and business_date='2026-12-06'",
 "update source_files set kind='doc_clarify' where storage_path=$1||'/current'",
 "update source_files set file_name='OTHER_ACCOUNT_2026-12-07.pdf' where storage_path=$1||'/current'",
 "update source_files set company='OTHER' where storage_path=$1||'/keeper'",
 "update daily_recon_jobs set attempt_count=1 where company=$2 and business_date='2026-12-07'",
 "insert into exceptions(id,company,business_date,status,system_amount) values(gen_random_uuid(),$2,'2026-12-07','closed',1)",
 "insert into manual_primary_results values(gen_random_uuid(),$2,'2026-12-07')",
 "insert into audit_run_preflight_drafts values(gen_random_uuid(),$2,'2026-12-07')"
];
for(const [i,sql] of changes.entries()){const n=500+i*20,c='REJECT'+i;await setup(n,c);await db.query(sql.includes('$1')?sql:sql.replaceAll('$2','$1'),sql.includes('$1')?[c+'/'+n]:[c]);await actor('admin',[c]);assert.equal((await correct(n,c)).rows[0].r.pre_run_duplicate,false,sql);await db.exec('reset role');const saved=await protectedState();await assert.rejects(release(n));assert.equal(await protectedState(),saved,'failed repair must not change protected records');}
// A second independent hold cannot be lifted, even with otherwise valid proof.
await setup(900,'INDEPENDENT');await db.query("insert into audit_run_holds values('INDEPENDENT','2026-12-07',true,'Independent hold must remain',1,$1,now())",[id(1)]);await actor('admin',['INDEPENDENT']);await correct(900,'INDEPENDENT');await db.exec('reset role');await assert.rejects(release(900),/Scope changed/);
for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'release_verified_wrong_day_duplicate(uuid,integer,integer)','execute') b",[role])).rows[0].b,false);
assert.equal((await db.query("select has_function_privilege('service_role','release_verified_wrong_day_duplicate(uuid,integer,integer)','execute') b")).rows[0].b,true);
console.log('PASS previous-day accepted-byte proof, current-day account replacement, nine-company future quarantine, scoped untouched-day repair, append-only revision, retry idempotency, role/stale/independent-hold guards and preserved raw evidence/results/closed cases. Synthetic PostgreSQL only.');await db.close();
