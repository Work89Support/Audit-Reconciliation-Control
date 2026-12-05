import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.argv[2]||'@electric-sql/pglite');
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role;
create table mail_batches(id uuid primary key,company text,business_date date,received_at timestamptz default now());
create table source_files(id uuid primary key,batch_id uuid,file_name text,company text,kind text default 'stm_pdf',parsed boolean default false,parse_error text,row_count int,parsed_at timestamptz,storage_path text,checksum text,size_bytes bigint,created_at timestamptz default now());
create table source_file_ocr(source_file_id uuid primary key,provider text,confidence numeric,page_count int,line_count int,extracted_text text,rows jsonb,updated_at timestamptz);
create table recon_runs(id uuid primary key,company text,business_date date,file_ids uuid[] default '{}',matched int default 200);
create table daily_recon_jobs(id uuid primary key,company text,business_date date,last_run_id uuid,status text default 'completed',is_archived boolean default false,rerun_requested_at timestamptz,managed boolean default false);
create table audit_run_holds(company text,business_date date,paused boolean);
create table audit_source_revisions(source_file_id uuid,revision int,excluded boolean,replacement_file_id uuid,kind text,company text,business_date date);
create table exceptions(id uuid primary key,company text,business_date date,run_id uuid,bank text default 'BBL',account text,direction text,system_amount numeric,bank_amount numeric,status text default 'open',ex_type text default 'missing_stm',resolved_at timestamptz,resolved_by text,manual_pair_id uuid,case_closure_request_id uuid,governance_request_id uuid,superseded_by_exception_id uuid,auto_closed boolean default false,late_bbl_source_file_id uuid,closure_rule text,resolution_note text,updated_at timestamptz default now(),bo_date date,bo_time text,is_current boolean default true);
create table late_bbl_resolution_batches(source_file_id uuid primary key,company text,business_date date,outcome text,parsed_rows int,reason text,closed_cases int default 0,ambiguous_rows int default 0,unmatched_rows int default 0,processed_at timestamptz default now(),updated_at timestamptz default now());
create table late_bbl_resolution_items(id bigserial primary key,source_file_id uuid,source_row int,exception_id uuid unique,amount numeric,account text,direction text,evidence jsonb,created_at timestamptz default now(),unique(source_file_id,source_row));
create table audit_log(actor text,action text,entity text,target text,detail text,meta jsonb);
create function audit_source_scope_managed(c text,d date) returns boolean language sql stable as $$select coalesce((select managed from daily_recon_jobs where company=c and business_date=d),false)$$;
create function late_bbl_overlay_job_isolated(j uuid) returns boolean language sql stable as $$select true$$;
create function refresh_daily_recon_job(d date,c text) returns void language sql as $$select$$;
create function late_bbl_case_is_current(eid uuid) returns boolean language sql stable as $$select exists(select 1 from exceptions e join daily_recon_jobs j on j.company=e.company and j.business_date=e.business_date and j.last_run_id=e.run_id where e.id=eid and e.is_current and e.superseded_by_exception_id is null and j.status in('completed','needs_review'))$$;`);
await db.exec(await fs.readFile(new URL('./fixtures/late-bbl-resolver-v1.sql',import.meta.url),'utf8'));
const migration=await fs.readFile(new URL('../supabase/20261205_late_bbl_ordered_occurrences.sql',import.meta.url),'utf8');
const day=(await db.query('select current_date::text d')).rows[0].d;
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.v;
const reset=async()=>db.exec('truncate audit_log,late_bbl_resolution_items,late_bbl_resolution_batches,exceptions,audit_source_revisions,audit_run_holds,daily_recon_jobs,recon_runs,source_file_ocr,source_files,mail_batches restart identity');
const pattern=[7,-91,91,310,12,9,37,66,45,45,7,37,220,-84,24]; // minus = deposit
async function fixture(company='AT4',values=pattern){
 await reset();let balance=10000;
 const rows=values.map((a,i)=>({bank:'BBL',noTime:true,company,date:day,account:'1110000001',rowNo:i+20,amount:Math.abs(a),direction:a<0?'deposit':'withdraw',balance:(balance+=-a),raw:`SYNTHETIC ROW ${i+20}`}));
 await db.query('insert into mail_batches(id,company,business_date) values($1,$2,$3)',[id(1),company,day]);
 await db.query('insert into source_files(id,batch_id,file_name,company) values($1,$2,$3,$4)',[id(2),id(1),`${company}_STM_BBL_SYNTHETIC.pdf`,company]);
 await db.query('insert into recon_runs(id,company,business_date) values($1,$2,$3)',[id(3),company,day]);
 await db.query('insert into daily_recon_jobs(id,company,business_date,last_run_id) values($1,$2,$3,$4)',[id(4),company,day,id(3)]);
 for(let i=0;i<rows.length;i++)await db.query('insert into exceptions(id,company,business_date,run_id,account,direction,system_amount,bo_date,bo_time) values($1,$2,$3,$4,$5,$6,$7,$3,$8)',[id(100+i),company,day,id(3),rows[i].account,rows[i].direction==='deposit'?'ฝาก':'ถอน',rows[i].amount,`${String(8+Math.floor(i/4)).padStart(2,'0')}:${String((i%4)*12).padStart(2,'0')}:00`]);
 return rows;
}
const apply=rows=>scalar("select apply_late_bbl_case_resolution($1,$2,'synthetic-operator') v",[id(2),{ocr_used:true,ocr_provider:'synthetic',ocr_page_count:1,ocr_rows:rows}]);
const plan=rows=>scalar('select late_bbl_ordered_occurrence_plan($1,$2) v',[id(2),rows]);
const prepare=async rows=>{await db.query('update source_files set parsed=true,row_count=$1,parse_error=null',[rows.length]);await db.query("insert into source_file_ocr(source_file_id,rows) values($1,$2) on conflict(source_file_id) do update set rows=excluded.rows",[id(2),rows]);};
const state=()=>scalar("select jsonb_build_object('runs',(select jsonb_agg(to_jsonb(r)) from recon_runs r),'cases',(select jsonb_agg(to_jsonb(e) order by id) from exceptions e),'items',(select jsonb_agg(to_jsonb(i) order by source_row) from late_bbl_resolution_items i),'audit',(select count(*) from audit_log)) v");
let rows=await fixture();
// A second same-value BO later in the day must not steal the midday source row.
await db.query("insert into exceptions(id,company,business_date,run_id,account,direction,system_amount,bo_date,bo_time) values($1,'AT4',$2,$3,'1110000001','ถอน',310,$2,'23:56:00')",[id(900),day,id(3)]);
const original=await state();const old=await apply(rows);assert.equal(old.outcome,'review');assert.equal(old.closed_cases,8);
const alreadyClosed=await scalar("select jsonb_agg(to_jsonb(e) order by id) v from exceptions e where status='closed'");
const priorItems=(await state()).items;
await db.exec(migration);await db.exec(migration);
let result=await apply(rows);assert.equal(result.closed_cases,15);assert.equal(result.ambiguous_rows,0);assert.equal(result.outcome,'completed');
assert.equal(await scalar("select status v from exceptions where id=$1",[id(900)]),'open');
assert.deepEqual(await scalar("select jsonb_agg(to_jsonb(e) order by id) v from exceptions e where id=any($1::uuid[])",[alreadyClosed.map(x=>x.id)]),alreadyClosed);
let after=await state();assert.deepEqual(after.runs,original.runs);assert.equal(after.cases.length,original.cases.length);
for(const item of priorItems)assert.deepEqual(after.items.find(x=>x.id===item.id),item);
const beforeReplay=await state();assert.equal((await apply(rows)).idempotent,true);assert.deepEqual(await state(),beforeReplay);

// SK8-like repeated occurrences, including same bank time for distinct amounts.
rows=await fixture('SK8',[7,29,41,93,39,13,23,17,7,19,83,79,27,37,23,35,21,11,16,11,6,88,7,-88]);
await db.query('update exceptions set bo_time=(select bo_time from exceptions where id=$1) where id=$2',[id(100),id(101)]);
result=await apply(rows);assert.equal(result.closed_cases,24);assert.equal(result.ambiguous_rows,0);
assert.equal((await state()).items.length,24);

// Planner tests are real SQL reads and may never mutate a case, primary or ledger.
for(const [name,mutate] of [
 ['excluded source',async()=>db.query('insert into audit_source_revisions(source_file_id,revision,excluded) values($1,1,true)',[id(2)])],
 ['replacement',async()=>db.query('insert into audit_source_revisions(source_file_id,revision,replacement_file_id) values($1,1,$2)',[id(2),id(999)])],
 ['held scope',async()=>db.query('insert into audit_run_holds values($1,$2,true)',['AT4',day])],
 ['running job',async()=>db.exec("update daily_recon_jobs set status='running'")],
 ['explicit retry',async()=>db.exec('update daily_recon_jobs set rerun_requested_at=now()')],
 ['managed scope',async()=>db.exec('update daily_recon_jobs set managed=true')],
 ['already in primary',async()=>db.query('update recon_runs set file_ids=$1',[[id(2)]])],
 ['stale cases',async()=>db.exec('update exceptions set is_current=false')],
 ['changed source company',async()=>db.query('insert into audit_source_revisions(source_file_id,revision,company) values($1,1,$2)',[id(2),'SK8'])],
 ['changed day',async()=>db.query("insert into audit_source_revisions(source_file_id,revision,business_date) values($1,1,current_date-1)",[id(2)])],
 ]){
  rows=await fixture();await prepare(rows);await mutate();const before=await state();assert.deepEqual(await plan(rows),[],name);assert.deepEqual(await state(),before,name+' read only');
 }
for(const [name,mutate] of [
 ['discontinuous balance',r=>r[3].balance++],['duplicate physical row',r=>r[3].rowNo=r[2].rowNo],
 ['wrong day',r=>r[3].date='2000-01-01'],['wrong bank',r=>r[3].bank='SCB'],
 ['wrong company',r=>r[3].company='SK8'],['wrong account',r=>r[3].account='1110000002'],
 ['clocked row',r=>r[3].noTime=false],['fee',r=>r[3].isBankCharge=true],
 ['missing balance',r=>delete r[3].balance],['zero amount',r=>r[3].amount=0],
 ['reversed order',r=>r.reverse()],['missing source row',r=>r.splice(3,1)],
 ]){rows=await fixture();mutate(rows);await prepare(rows);assert.deepEqual(await plan(rows),[],name);}
rows=await fixture();await prepare(rows);const changed=structuredClone(rows);changed[0].raw='DIFFERENT';assert.deepEqual(await plan(changed),[],'immutable stored evidence');
rows=await fixture('3XB');await prepare(rows);assert.deepEqual(await plan(rows),[],'scope is AT4/SK8 only');

// Refuse unsafe assignments rather than filtering protected candidates away.
for(const mutation of ["status='closed'","manual_pair_id='00000000-0000-4000-8000-000000000999'","case_closure_request_id='00000000-0000-4000-8000-000000000999'","bo_time=null"]){
 rows=await fixture();await prepare(rows);await db.exec(`update exceptions set ${mutation} where id='${id(108)}'`);
 const p=await plan(rows);assert.ok(!p.some(x=>[28,29].includes(Number(x.row))),mutation);
}
rows=await fixture();await prepare(rows);await db.query('update exceptions set bo_time=(select bo_time from exceptions where id=$1) where id=$2',[id(108),id(109)]);
assert.ok(!(await plan(rows)).some(x=>[28,29].includes(Number(x.row))),'identical amount/time is not a proven order');
rows=await fixture();await prepare(rows);await db.query('delete from exceptions where id=$1',[id(109)]);assert.ok(!(await plan(rows)).some(x=>[28,29].includes(Number(x.row))),'count mismatch remains review');

// Neither anonymous nor authenticated UI callers can invoke the privileged planner.
await db.exec('set role authenticated');await assert.rejects(plan(rows),/permission denied/);await db.exec('reset role');
await db.exec('set role anon');await assert.rejects(plan(rows),/permission denied/);await db.exec('reset role');
await db.close();console.log('PASS late BBL ordered occurrence SQL: repeated amounts, anchored midday choice, immutable closed cases/ledger/primary, idempotency, source/hold/role isolation and unsafe input rejection.');
