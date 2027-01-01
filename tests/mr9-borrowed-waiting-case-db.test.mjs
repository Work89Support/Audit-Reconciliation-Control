import fs from 'node:fs';
import assert from 'node:assert/strict';
async function main(){
const {PGlite}=await import(process.argv[2]);
const base=fs.readFileSync('tests/all-company-primary-handoff-db.test.mjs','utf8');
const setup=base.slice(base.indexOf('const db='),base.indexOf('const companies='));
const {db,id}=await new (Object.getPrototypeOf(async function(){}).constructor)('PGlite','fs',setup+';return {db,id};')(PGlite,fs);
await db.exec(`
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
create or replace function current_app_role() returns text language sql stable security definer as $$select case when role='audit_assistant' then 'monitor' else role end from app_profiles where user_id=auth.uid() and active$$;
alter table recon_runs add column summary jsonb default '{}',add column file_ids uuid[];
alter table daily_recon_jobs add column claimed_at timestamptz,add column rerun_requested_at timestamptz,add column bo_waiting_snapshot jsonb;
alter table account_recheck_jobs add column lease_expires_at timestamptz;
alter table manual_primary_results add column retain_waiting_without_cases boolean default false;
alter table manual_primary_case_items drop constraint manual_primary_case_items_exception_id_key;
create unique index manual_primary_case_items_version_case on manual_primary_case_items(primary_id,exception_id);
create table mail_batches(id uuid primary key,company text,business_date date);
create table source_files(id uuid primary key,batch_id uuid,company text,kind text,parsed boolean,parse_error text,checksum text);
create table test_blocked(company text primary key,blocked boolean);
create function audit_run_blocked(c text,d date) returns boolean language sql stable as $$select coalesce((select blocked from test_blocked where company=c),false)$$;
create table test_hold(held boolean);insert into test_hold values(false);
create function account_review_hold_id(c text,d date,a text,t text) returns uuid language sql stable as $$select case when (select held from test_hold) then '${id(9999)}'::uuid end$$;
insert into app_profiles values('${id(5)}','shift_lead',true),('${id(6)}','exec',true),('${id(7)}','audit_assistant',true);
insert into user_company_access values('${id(3)}','MR9'),('${id(5)}','MR9'),('${id(6)}','MR9'),('${id(7)}','MR9');
`);
const old=fs.readFileSync('supabase/20261010_bo_waiting_cases.sql','utf8');
await db.exec(old.slice(old.indexOf('create or replace function public.register_bo_waiting_cases'),old.indexOf('-- New trusted worker snapshots')));
const migration=fs.readFileSync('supabase/20270101_mr9_borrowed_waiting_case_action.sql','utf8');
try{await db.exec(migration);await db.exec(migration);}catch(e){console.error('MIGRATION',JSON.stringify({position:e.position,internalPosition:e.internalPosition,where:e.where,detail:e.detail,queryTail:e.internalQuery?.slice(-600)}));throw e;}
const read=async(q,a=[])=>(await db.query(q,a)).rows;
const actor=async n=>{await db.exec('reset role');await db.query("select set_config('test.actor',$1,false)",[n?id(n):'']);await db.exec('set role authenticated');};
let serial=100;
async function seed({company='MR9',manual=false,noRun=false,heading='บัญชีPM บ้านอื่น SYNTHETIC-ACCOUNT',direction='withdraw'}={}){
 await db.exec('reset role');const n=serial;serial+=20;
 const day='2027-01-'+String((n-100)/20+1).padStart(2,'0'),run=id(n),file=id(n+1),pm=id(n+2),batch=id(n+3),job=id(n+4),request=id(n+5),primary=id(n+6);
 const files=[{id:file,physical_source_file_id:file,company,business_date:day,kind:'bo_main',checksum:'BO-'+n},{id:pm,physical_source_file_id:pm,company,business_date:day,kind:'pm_statement',checksum:'PM-'+n}];
 const w={company,account:'SYNTHETIC-ACCOUNT',direction,systemAmount:250,bankAmount:null,stmSource:null,boDate:day,boTime:'12:30:00',boRaw:`REF-SYNTHETIC | ${day} 12:30 | ${direction==='withdraw'?'ถอน':'ฝาก'} | SYNTHETIC | SYNTHETIC | ${heading} | 250.00 | | | ${day} 12:30 | | SYNTHETIC`,boSource:{fileId:file,row:10},customerDetails:{bo:{user:'SYNTHETIC',reference:'REF-SYNTHETIC',performedBy:'SYNTHETIC'},stm:null}};
 const proof=[{bo:{fileId:file,row:2},stm:{fileId:pm,row:2},amount:100}];
 const report={quality:'passed',company,date:day,matched:1,bo_count:2,stm_count:1,match_evidence:proof,exceptions:[],summary:{waiting_bo:[w]},source_files:[{id:file,parsed:true,row_count:2}]};
 await db.query('insert into mail_batches values($1,$2,$3)',[batch,company,day]);
 await db.query("insert into source_files values($1,$2,$3,'bo_main',true,null,$4)",[file,batch,company,files[0].checksum]);
 await db.query('insert into test_manifest values($1,$2) on conflict(company) do update set files=excluded.files',[company,JSON.stringify(files)]);
 await db.query('insert into recon_runs values($1,$2,$3,1,2,1,0,$4,$5)',[run,company,day,JSON.stringify({match_evidence:proof,waiting_bo:[w]}),[file,pm]]);
 await db.query("insert into daily_recon_jobs(id,company,business_date,last_run_id,status,bo_waiting_snapshot) values($1,$2,$3,$4,'completed',$5)",[job,company,day,noRun?null:run,JSON.stringify({company,business_date:day,waiting_bo:[w]})]);
 if(manual){
  await db.query("insert into account_recheck_jobs(id,company,business_date,account,direction,mode,status,revision,base_run_id,snapshot,selected_file_ids,result) values($1,$2,$3,'ALL','all','account','confirmed',1,$4,$5,$6,$7)",[request,company,day,noRun?null:run,JSON.stringify({effective_files:files}),[file,pm],JSON.stringify(report)]);
  await db.query("insert into manual_primary_results(id,company,business_date,recheck_id,base_run_id,report,source_stamp,accepted_by,reason,retain_waiting_without_cases) values($1,$2,$3,$4,$5,$6,manual_primary_sources($7),$8,'Synthetic accepted report unchanged',true)",[primary,company,day,request,noRun?null:run,JSON.stringify(report),JSON.stringify(files),id(1)]);
  await db.query("insert into manual_primary_case_sets(primary_id,company,business_date,confirmed_by,reason,case_count) values($1,$2,$3,$4,'Synthetic existing case registry',0)",[primary,company,day,id(1)]);
 }
 return {company,day,run:noRun?null:run,storedRun:run,file,pm,job,request,primary:manual?primary:null,w,files,report};
}
const call=async(s,patch={})=>{const p={...s,...patch};return (await read('select open_mr9_borrowed_waiting_case($1,$2,$3,$4,$5) r',[p.day,p.run,p.file,p.row??10,p.primary]))[0].r;};
const snapshot=async s=>JSON.stringify((await read(`select (select to_jsonb(j) from daily_recon_jobs j where id=$1) job,(select to_jsonb(r) from recon_runs r where id=$2) run,(select to_jsonb(v) from manual_primary_results v where id=$3) primary`,[s.job,s.storedRun,s.primary]))[0]);
const s=await seed();await actor(3);const first=await call(s);assert.equal(first.created,1);assert.equal(first.status,'open');
const result=(await read('select * from exceptions where id=$1',[first.case_id]))[0];assert.equal(result.risk_amount,'0');assert.equal(result.bank_amount,null);assert.equal(result.system_amount,'250');assert.equal(result.run_id,s.run);
const replay=await call(s);assert.equal(replay.created,0);assert.equal(replay.case_id,first.case_id);
const simultaneous=await Promise.all([call(s),call(s)]);assert.ok(simultaneous.every(r=>r.created===0&&r.case_id===first.case_id));
assert.equal((await read('select count(*) n from exceptions where business_date=$1',[s.day]))[0].n,1);
const run=(await read('select * from recon_runs where id=$1',[s.run]))[0];assert.equal(run.matched,1);assert.equal(run.exception_count,1);assert.deepEqual(run.summary.match_evidence,[{bo:{fileId:s.file,row:2},stm:{fileId:s.pm,row:2},amount:100}]);
await db.exec('reset role');await db.query("update exceptions set status='closed' where id=$1",[first.case_id]);const closed=JSON.stringify((await read('select * from exceptions where id=$1',[first.case_id]))[0]);await actor(3);assert.equal((await call(s)).status,'closed');assert.equal(JSON.stringify((await read('select * from exceptions where id=$1',[first.case_id]))[0]),closed);
await assert.rejects(call(s,{row:11}),/แถวรอ STM/);await assert.rejects(call(s,{run:id(999)}),/รอบงานเปลี่ยน/);await assert.rejects(call(s,{primary:id(999)}),/ผลหลักเปลี่ยน/);
for(const n of [0,2,4,5,6]){await actor(n);await assert.rejects(call(s),/สิทธิ์ MR9/);}
await actor(7);assert.equal((await call(s)).case_id,first.case_id);
await db.exec('reset role');await db.exec('set role anon');await assert.rejects(call(s),/permission denied/);await db.exec('reset role');
for(const [kind,change,pattern]of [
 ['not borrowed',async x=>{x.w.boRaw=x.w.boRaw.replace('บัญชีPM บ้านอื่น SYNTHETIC-ACCOUNT','AUTOPEER');},/PM บ้านอื่น/],
 ['STM pointer',async x=>{x.w.stmSource={fileId:x.pm,row:10};},/PM บ้านอื่น/],
 ['unparsed',async x=>db.query('update source_files set parsed=false where id=$1',[x.file]),/อ่านสำเร็จ/],
 ['excluded',async x=>{x.files[0].excluded=true;await db.query('update test_manifest set files=$1 where company=$2',[JSON.stringify(x.files),'MR9']);},/อ่านสำเร็จ/],
 ['already matched',async x=>db.query("update recon_runs set summary=jsonb_set(summary,'{match_evidence}',$1) where id=$2",[JSON.stringify([{bo:{fileId:x.file,row:10}}]),x.run]),/จับคู่แล้ว/],
 ['global hold',async()=>db.exec("insert into test_blocked values('MR9',true) on conflict(company) do update set blocked=true"),/ยังไม่พร้อม/],
 ['account hold',async()=>db.exec('update test_hold set held=true'),/พักตรวจ/],
]){
 const x=await seed();await change(x);await db.query('update daily_recon_jobs set bo_waiting_snapshot=$1 where id=$2',[JSON.stringify({company:'MR9',business_date:x.day,waiting_bo:[x.w]}),x.job]);await actor(3);const before=await snapshot(x);await assert.rejects(call(x),pattern,kind);assert.equal(await snapshot(x),before,kind+' performs no writes');await db.exec('reset role');await db.exec('delete from test_blocked;update test_hold set held=false');
}
const other=await seed({company:'3XB'});await actor(1);await assert.rejects(call(other),/query returned no rows|รอบงานเปลี่ยน/);
for(const noRun of [false,true]){
 const m=await seed({manual:true,noRun,direction:'deposit'});const before=await snapshot(m);await actor(3);const opened=await call(m);assert.equal(opened.created,1);assert.equal(opened.primary_id,m.primary);assert.equal(await snapshot(m),before,'accepted report and base run remain exact');
 const items=await read('select * from manual_primary_case_items where primary_id=$1',[m.primary]);assert.equal(items.length,1);assert.equal(items[0].row_kind,'waiting');assert.equal(items[0].exception_id,opened.case_id);assert.equal((await call(m)).case_id,opened.case_id);
 assert.equal((await read('select case_count from manual_primary_case_sets where primary_id=$1',[m.primary]))[0].case_count,1);
 await db.exec('reset role');await db.query("update test_manifest set files=jsonb_set(files,'{0,checksum}','\"CHANGED\"') where company='MR9'");await actor(3);await assert.rejects(call(m),/หลักฐานเปลี่ยน/);
}
// Legacy parsed BO files can lack checksums; exact physical identity still works.
for(const manual of [false,true]){
 const legacy=await seed({manual});legacy.files[0].checksum=null;
 await db.query('update source_files set checksum=null where id=$1',[legacy.file]);
 await db.query("update test_manifest set files=$1 where company='MR9'",[JSON.stringify(legacy.files)]);
 if(manual)await db.query('update manual_primary_results set source_stamp=manual_primary_sources($1) where id=$2',[JSON.stringify(legacy.files),legacy.primary]);
 await actor(3);const prior=await snapshot(legacy),opened=await call(legacy);assert.equal(opened.created,1);assert.equal((await call(legacy)).case_id,opened.case_id);
 if(manual)assert.equal(await snapshot(legacy),prior,'legacy checksum does not alter accepted manual report');
 await db.exec('reset role');
}
// Unknown checksums cannot collapse different BO transactions. An exact raw
// source copy reuses history even if its physical row moved in the new export.
const legacyCopy=await seed();await db.query("update source_files set checksum='' where id=$1",[legacyCopy.file]);await actor(3);
const legacyOriginal=await call(legacyCopy);await db.exec('reset role');await db.query("update exceptions set status='closed' where id=$1",[legacyOriginal.case_id]);
const legacyFrozen=JSON.stringify((await read('select * from exceptions where id=$1',[legacyOriginal.case_id]))[0]);
for(const [copyId,row,raw,expectedCreated]of [[id(8871),11,legacyCopy.w.boRaw,0],[id(8872),10,legacyCopy.w.boRaw.replace('REF-SYNTHETIC','DIFFERENT-SYNTHETIC-REF'),1]]){
 await db.query('insert into source_files select $1,batch_id,company,kind,parsed,parse_error,checksum from source_files where id=$2',[copyId,legacyCopy.file]);
 legacyCopy.files[0]={...legacyCopy.files[0],id:copyId,physical_source_file_id:copyId,checksum:''};
 await db.query("update test_manifest set files=$1 where company='MR9'",[JSON.stringify(legacyCopy.files)]);
 const w={...legacyCopy.w,boRaw:raw,boSource:{fileId:copyId,row}};
 await db.query('update recon_runs set file_ids=array_append(file_ids,$1) where id=$2',[copyId,legacyCopy.run]);
 await db.query('update daily_recon_jobs set bo_waiting_snapshot=$1 where id=$2',[JSON.stringify({company:'MR9',business_date:legacyCopy.day,waiting_bo:[w]}),legacyCopy.job]);
 await actor(3);const result=await call(legacyCopy,{file:copyId,row});assert.equal(result.created,expectedCreated);
 if(!expectedCreated){assert.equal(result.case_id,legacyOriginal.case_id);assert.equal(result.status,'closed');}
 else assert.notEqual(result.case_id,legacyOriginal.case_id,'equal amounts with unknown checksums are different sources');
 await db.exec('reset role');
}
assert.equal(JSON.stringify((await read('select * from exceptions where id=$1',[legacyOriginal.case_id]))[0]),legacyFrozen);
// Byte-identical BO copies must reuse a closed original without altering its history.
const copied=await seed();await actor(3);const original=await call(copied);await db.exec('reset role');
await db.query("update exceptions set status='closed' where id=$1",[original.case_id]);
const frozen=JSON.stringify((await read('select * from exceptions where id=$1',[original.case_id]))[0]),copy=id(8888);
await db.query('insert into source_files select $1,batch_id,company,kind,parsed,parse_error,checksum from source_files where id=$2',[copy,copied.file]);
copied.files[0]={...copied.files[0],id:copy,physical_source_file_id:copy};copied.w.boSource.fileId=copy;
await db.query("update test_manifest set files=$1 where company='MR9'",[JSON.stringify(copied.files)]);
await db.query('update recon_runs set file_ids=array_append(file_ids,$1) where id=$2',[copy,copied.run]);
await db.query('update daily_recon_jobs set bo_waiting_snapshot=$1 where id=$2',[JSON.stringify({company:'MR9',business_date:copied.day,waiting_bo:[copied.w]}),copied.job]);
await actor(3);const reused=await call(copied,{file:copy});assert.equal(reused.case_id,original.case_id);assert.equal(reused.created,0);assert.equal(reused.status,'closed');assert.equal(JSON.stringify((await read('select * from exceptions where id=$1',[original.case_id]))[0]),frozen);
// A previously closed source is history, not a new member of the accepted case set.
const historical=await seed({manual:true});const historicalId=id(8890);
await db.query("insert into exceptions(id,company,business_date,account,direction,system_amount,status,bo_raw,customer_details) values($1,'MR9',$2,'SYNTHETIC-ACCOUNT','ถอน',250,'closed',$3,$4)",[historicalId,historical.day,historical.w.boRaw,JSON.stringify({source_rows:{bo:historical.w.boSource}})]);
const frozenHistory=JSON.stringify((await read('select * from exceptions where id=$1',[historicalId]))[0]);await actor(3);
const historyResult=await call(historical);assert.equal(historyResult.case_id,historicalId);assert.equal(historyResult.created,0);assert.equal(historyResult.status,'closed');assert.equal((await read('select case_count from manual_primary_case_sets where primary_id=$1',[historical.primary]))[0].case_count,0);assert.equal(JSON.stringify((await read('select * from exceptions where id=$1',[historicalId]))[0]),frozenHistory);
const amb=await seed();await actor(3);const opened=await call(amb);await db.exec('reset role');await db.query("insert into exceptions(id,company,business_date,direction,system_amount,status,customer_details) select $1,company,business_date,direction,system_amount,'open',customer_details from exceptions where id=$2",[id(9900),opened.case_id]);await actor(3);await assert.rejects(call(amb),/ต้นทางซ้ำ/);
await db.close();console.log('PASS MR9 on-demand SQL: automatic/manual/null-base run; explicit clicks only; exact source scope, role/company gates, stale/matched/held/invalid sources fail closed; replay uses original cases; closed history and accepted reports unchanged. Synthetic PostgreSQL only.');
}
main().catch(e=>{console.error(e.stack?.split('\n').slice(0,5).join('\n')||e.message);process.exitCode=1;});
