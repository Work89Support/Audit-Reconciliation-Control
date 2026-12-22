import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);
const db=new PGlite();
const schema=fs.readFileSync('supabase/schema.sql','utf8');
await db.exec(`create role anon;create role authenticated;create role service_role;
create table recon_runs(id uuid primary key);
${schema.match(/create table if not exists public\.recon_requirements \([\s\S]*?\n\);/)[0]}
${schema.match(/create table if not exists public\.daily_recon_jobs \([\s\S]*?\n\);/)[0]}
${schema.match(/create table if not exists public\.recon_notifications \([\s\S]*?\n\);/)[0]}
create table mail_batches(id uuid primary key,company text,business_date date,business_system text);
create table source_files(id uuid primary key,batch_id uuid,company text,file_name text,kind text,parsed boolean,parse_error text);
create table exceptions(id uuid primary key,status text,detail text);
insert into exceptions values(gen_random_uuid(),'closed','preserved history');
insert into recon_requirements(company,required_groups) values
('*','[["stm_pdf","pm_statement"],["bo_main"]]'),
('MR9','[["stm_pdf"],["bo_main","manual_credit","manual_payment"]]'),
('MC8','[["stm_pdf"],["bo_main"]]');`);
await db.exec(`create function materialize_bo_waiting_cases_for_job(p_job_id uuid) returns jsonb language plpgsql security definer as $$ begin
insert into exceptions values(gen_random_uuid(),'open','legacy waiting');return jsonb_build_object('legacy',true);end $$;`);
const refresh=fs.readFileSync('supabase/20260824_recon_file_scope_fix.sql','utf8').match(/create or replace function public\.refresh_daily_recon_job\([\s\S]*?\n\$\$;/)[0];
await db.exec(refresh);
const add=async(date,company,kinds)=>{const batch=(await db.query('insert into mail_batches values(gen_random_uuid(),$1,$2,null) returning id',[company,date])).rows[0].id;
for(const kind of kinds)await db.query('insert into source_files values(gen_random_uuid(),$1,$2,$3,$4,true,null)',[batch,company,company+'_'+kind+'_'+date+'.xlsx',kind]);};
await add('2026-12-21','MR9',['bo_main','pm_statement']);
await add('2026-12-21','MC8',['bo_main','pm_statement']);
const job=async(date,company)=>(await db.query('select to_jsonb(refresh_daily_recon_job($1,$2)) j',[date,company])).rows[0].j;
assert.equal((await job('2026-12-21','MR9')).status,'waiting_files');
const before=(await db.query("select jsonb_agg(to_jsonb(j)) value from daily_recon_jobs j")).rows[0].value;
const patch=fs.readFileSync('supabase/20261222_mr9_pm_ready.sql','utf8');
await db.exec(fs.readFileSync('supabase/20261021_mr9_statement_completeness_gate.sql','utf8').match(/create or replace function public\.mr9_bo_first_preflight_warnings\([\s\S]*?end \$\$;/)[0]);
const partial={summary:{bo_first:{complete:false,missing:[{identity:'synthetic-bank',rows:1}]},waiting_bo:[{status:'waiting_source'}]}};
assert.equal((await db.query("select mr9_bo_first_preflight_warnings('MR9',$1) v",[partial])).rows[0].v[0].code,'mr9_bo_first_source_missing');
await db.exec(patch);await db.exec(patch);
assert.deepEqual((await db.query("select mr9_bo_first_preflight_warnings('MR9',$1) v",[partial])).rows[0].v,[]);
assert.equal((await db.query("select mr9_bo_first_preflight_warnings('MR9','{}') v")).rows[0].v[0].code,'mr9_bo_first_receipt_missing');
assert.deepEqual((await db.query("select mr9_bo_first_preflight_warnings('MC8','{}') v")).rows[0].v,[]);
assert.deepEqual((await db.query('select jsonb_agg(to_jsonb(j)) value from daily_recon_jobs j')).rows[0].value,before,'Migration does not requeue any job');
const ready=await job('2026-12-21','MR9');assert.equal(ready.status,'ready');assert.deepEqual(ready.missing_groups,[]);assert.equal(ready.file_count,2);assert.equal(ready.parsed_count,2);
assert.equal((await job('2026-12-21','MC8')).status,'waiting_files','Other company policy unchanged');
for(const [date,kinds] of [['2026-12-22',['bo_main']],['2026-12-23',['pm_statement']],['2026-12-24',['bo_main','stm_pdf']]]){
 await add(date,'MR9',kinds);assert.equal((await job(date,'MR9')).status,date==='2026-12-24'?'ready':'waiting_files');
}
const retained=(await db.query('select materialize_bo_waiting_cases_for_job($1) v',[ready.id])).rows[0].v;
assert.equal(retained.reason,'mr9_waiting_retained_without_cases');assert.equal(retained.created,0);
assert.deepEqual((await db.query('select status,detail from exceptions')).rows,[{status:'closed',detail:'preserved history'}]);
for(const [date,company] of [['2026-12-20','MR9'],['2026-12-21','MC8']]){
 const j=await job(date,company);assert.equal((await db.query('select materialize_bo_waiting_cases_for_job($1) v',[j.id])).rows[0].v.legacy,true,'Older MR9 and other company semantics preserved');
}
await db.exec('set role authenticated');await assert.rejects(db.query('select materialize_bo_waiting_cases_before_mr9_retained($1)',[ready.id]),/permission denied/);await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from recon_runs')).rows[0].n,0);
assert.doesNotMatch(patch,/refresh_daily|\b(insert|delete)\s|update public\.(daily_recon_jobs|exceptions|recon_runs|manual_primary_results)/i,'No operational row writes or historical refresh');
console.log('PASS MR9 BO+PM ready, BO-only/PM-only wait, bank STM accepted, idempotent config, no requeue or closed-case mutation, other company unchanged');
await db.close();
