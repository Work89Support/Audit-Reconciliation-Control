import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);
const baseline=fs.readFileSync('tests/all-company-primary-handoff-db.test.mjs','utf8');
const setup=baseline.slice(baseline.indexOf('const db='),baseline.indexOf('const companies='));
const {db,id}=await new (Object.getPrototypeOf(async function(){}).constructor)('PGlite','fs',setup+';return {db,id};')(PGlite,fs);
for(const name of ['20261017_primary_bo_timing_projection.sql','20261017_primary_count_breakdown.sql','20261017_primary_projection_bounded_payload.sql','20261018_primary_waiting_bo_timing_projection.sql'])await db.exec(fs.readFileSync('supabase/'+name,'utf8'));
// The live installation has this later wrapper around the tested timing
// projection. Preserve the complete chain when adding the threshold projection.
await db.exec(`do $$declare d text;begin
 d:=pg_get_functiondef('public.manual_primary_report_projection(jsonb)'::regprocedure);
 execute replace(d,'FUNCTION public.manual_primary_report_projection(','FUNCTION public.manual_primary_report_projection_before_bo_notice(');
end$$;
create function manual_primary_repeated_bo_notice_projection(p_report jsonb) returns jsonb language sql immutable as $$select p_report$$;
create or replace function manual_primary_report_projection(p_report jsonb) returns jsonb language sql immutable as $$
 select public.manual_primary_repeated_bo_notice_projection(
 public.manual_primary_report_projection_before_bo_notice(p_report))$$;`);
await db.exec(`create table unchanged_records(id integer primary key,payload jsonb);
insert into unchanged_records values(1,'{"status":"closed","amount":101}');`);
const migration=fs.readFileSync('supabase/20261219_3nf_threshold_source_count.sql','utf8');
await db.exec(migration);await db.exec(migration);
const source={bo:{fileId:'00000000-0000-4000-8000-000000000011',row:12},stm:null};
const base={company:'3NF',business_date:'2026-12-18',bank:'KBANK',direction:'ถอน',
 system_amount:100000,bank_amount:null,risk_amount:100000,amount_diff:0,
 bo_raw:'synthetic bank transaction',bo_date:'2026-12-18',bo_time:'04:31:15',
 customer_details:{source_rows:source}};
const host={...structuredClone(base),account:'1234567890',ex_type:'missing_stm',status:'open'};
const warning={...structuredClone(base),account:'KBANK',ex_type:'large_amount',status:'open'};
const report={company:'3NF',business_date:'2026-12-18',account:'ALL',direction:'all',quality:'passed',bo_count:1,stm_count:0,matched:0,exceptions:[host,warning],match_evidence:[],summary:{waiting_bo:[]}};
const links=async r=>(await db.query('select * from manual_primary_3nf_threshold_links($1)',[JSON.stringify(r)])).rows;
const count=async r=>(await db.query("select count(*)::integer n from manual_primary_counted_pointers(manual_primary_report_projection($1)) where s->>'fileId' is not null",[JSON.stringify(r)])).rows[0].n;
assert.deepEqual(await links(report),[{warning_index:1,source_index:0}]);assert.equal(await count(report),1);
const project=async r=>(await db.query('select manual_primary_report_projection($1) r',[JSON.stringify(r)])).rows[0].r;
const projected=await project(report);
assert.equal(projected.exceptions.length,1);
assert.deepEqual(projected.exceptions[0].customer_details.threshold_annotations[0].original_warning,warning);
assert.equal(projected.summary.threshold_annotation_count,1);
assert.equal(projected.summary.original_exception_count,2);
assert.deepEqual(await project(projected),projected,'projection is idempotent');
const scb=structuredClone(report);for(const e of scb.exceptions)e.bank='SCB';scb.exceptions[1].account='SCB';
assert.equal((await links(scb)).length,1);
for(const [name,change] of [
 ['other company',r=>{r.company='3XB';r.exceptions.forEach(e=>e.company='3XB');}],
 ['wrong report date',r=>r.business_date='2026-12-19'],
 ['different source row',r=>r.exceptions[1].customer_details.source_rows.bo.row=13],
 ['invalid source UUID',r=>r.exceptions.forEach(e=>e.customer_details.source_rows.bo.fileId='invalid')],
 ['invalid zero source row',r=>r.exceptions.forEach(e=>e.customer_details.source_rows.bo.row=0)],
 ['wrong amount',r=>r.exceptions[1].system_amount=99999],
 ['wrong risk',r=>r.exceptions[1].risk_amount=99999],
 ['wrong difference',r=>r.exceptions[1].amount_diff=1],
 ['wrong currency',r=>r.exceptions[1].currency='USD'],
 ['wrong direction',r=>r.exceptions[1].direction='ฝาก'],
 ['wrong bank',r=>r.exceptions[1].bank='SCB'],
 ['unknown bank',r=>{r.exceptions.forEach(e=>e.bank='BBL');r.exceptions[1].account='BBL';}],
 ['unknown alias',r=>r.exceptions[1].account='OTHER'],
 ['unresolved host account',r=>r.exceptions[0].account='KBANK'],
 ['different raw row',r=>r.exceptions[1].bo_raw+=' changed'],
 ['different time',r=>r.exceptions[1].bo_time='04:31:16'],
 ['different date',r=>r.exceptions[1].bo_date='2026-12-19'],
 ['STM amount exists',r=>r.exceptions[1].bank_amount=100000],
 ['STM pointer exists',r=>r.exceptions[1].customer_details.source_rows.stm={fileId:source.bo.fileId,row:1}],
 ['repeated warning',r=>r.exceptions.push(structuredClone(r.exceptions[1]))],
 ['multiple cash hosts',r=>r.exceptions.push(structuredClone(r.exceptions[0]))],
 ['already matched BO',r=>r.match_evidence.push({bo:structuredClone(source.bo),stm:null})],
 ['waiting BO also uses source',r=>r.summary.waiting_bo.push({boSource:structuredClone(source.bo)})],
 ['unknown alert type',r=>r.exceptions[1].ex_type='duplicate'],
]){const r=structuredClone(report);change(r);assert.equal((await links(r)).length,0,name+' stays blocked');}
const repeatedPair={...report,exceptions:[],match_evidence:[{bo:source.bo,stm:null},{bo:source.bo,stm:null}]};
assert.equal(await count(repeatedPair),2,'a BO reused in two pairs is still counted twice and rejected by the unchanged preview');
assert.equal(report.exceptions.length,2,'both existing review reasons remain in the raw report');
assert.equal((await db.query("select payload from unchanged_records where id=1")).rows[0].payload.status,'closed');
assert.ok(!/\b(?:update|insert into|delete from)\s+public\./i.test(migration),'definition-only migration');
// Full authenticated preview and atomic handoff: one case, original report
// and the complete threshold warning retained. No duplicate source key.
const file=source.bo.fileId,request=id(700),run=id(701),date=report.business_date;
const files=[{id:file,physical_source_file_id:file,company:'3NF',business_date:date,kind:'bo_main',checksum:'synthetic-original'}];
await db.query('insert into test_manifest values($1,$2)',['3NF',JSON.stringify(files)]);
await db.query('insert into recon_runs values($1,$2,$3,0,1,0,2)',[run,'3NF',date]);
await db.query("insert into daily_recon_jobs(id,company,business_date,last_run_id,status) values($1,'3NF',$2,$3,'completed')",[id(702),date,run]);
await db.query("insert into account_recheck_jobs values($1,'3NF',$2,'ALL','all','account','confirmed',1,$3,$4,$5,$6)",[request,date,run,JSON.stringify({effective_files:files}),[file],JSON.stringify(report)]);
await db.exec('set role authenticated');
const preview=(await db.query('select manual_primary_preview($1) p',[request])).rows[0].p;
assert.equal(preview.allowed,true,JSON.stringify(preview));assert.equal(preview.after.exception_count,1);assert.equal(preview.threshold_annotation_count,1);
const accepted=(await db.query("select accept_manual_primary_with_cases($1,$2,'Synthetic reviewed threshold projection',true) r",[request,preview.token])).rows[0].r;
assert.equal(accepted.case_set.created,1);
assert.equal((await db.query("select accept_manual_primary_with_cases($1,$2,'Synthetic reviewed threshold projection',true) r",[request,preview.token])).rows[0].r.case_set.created,0);
await db.exec('reset role');
assert.deepEqual((await db.query('select result from account_recheck_jobs where id=$1',[request])).rows[0].result,report);
assert.equal((await db.query('select count(*) n from manual_primary_case_items')).rows[0].n,1);
assert.deepEqual((await db.query('select customer_details from exceptions')).rows[0].customer_details.threshold_annotations[0].original_warning,warning);
console.log('PASS 3NF threshold projection: exact unique lineage/money, negative guards, authenticated atomic handoff, replay, original report/warning preserved');
await db.close();
