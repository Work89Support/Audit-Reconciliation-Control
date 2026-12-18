import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {PGlite}=await import(process.argv[2]||'@electric-sql/pglite');
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const source=async name=>fs.readFile(new URL('../supabase/'+name,import.meta.url),'utf8');
const definition=(sql,name)=>{
 const pattern=new RegExp('create or replace function public\\.'+name+'\\([\\s\\S]*?\\$\\$[\\s\\S]*?\\$\\$;','i');
 const found=sql.match(pattern);assert.ok(found,'Missing SQL function '+name);return found[0];
};
await db.exec(`create schema auth;create role anon;create role authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table app_profiles(user_id uuid primary key,role text,active boolean);
create table user_company_access(user_id uuid,company text);
create table audit_companies(code text primary key,active boolean);
insert into audit_companies values('3NF',true),('3XB',true),('INACTIVE',false);
create table exceptions(id uuid primary key,company text,business_date date,account text,bo_time time,occurred_at time,status text,system_amount numeric);
create table recon_runs(id uuid primary key,company text,summary jsonb);
create table account_review_holds(id uuid primary key,company text,account text,business_date date,time_from time,time_to time,reason text);
create table account_review_hold_continuations(hold_id uuid,effective_end_date date,release_reason text,revision integer);
insert into exceptions values('${id(101)}','3NF','2026-12-17','1110000001','12:00:00','12:00:00','open',123),
('${id(102)}','3NF','2026-12-17','1110000002','12:00:00','12:00:00','closed',456),
('${id(103)}','3XB','2026-12-17','1110000003','12:00:00','12:00:00','open',789),
('${id(104)}','INACTIVE','2026-12-17','1110000004','12:00:00','12:00:00','open',12);
insert into recon_runs values('${id(201)}','3NF','{"synthetic":true}');
insert into account_review_holds values('${id(301)}','3NF','1110000001','2026-12-17','00:00:00','23:59:59','SYNTHETIC HOLD');
insert into account_review_hold_continuations values('${id(301)}',null,null,1);`);
for(const [n,role,active] of [[1,'admin',true],[2,'lead',true],[3,'exec',true],[4,'monitor',true],[5,'monitor',true],[6,'audit_assistant',true],[7,'shift_lead',true],[8,'monitor',true],[9,'lead',false]])
 await db.query('insert into app_profiles values($1,$2,$3)',[id(n),role,active]);
for(const [n,company] of [[4,'3XB'],[5,'3NF'],[6,'3NF'],[7,'3NF'],[8,'*']])
 await db.query('insert into user_company_access values($1,$2)',[id(n),company]);
const authSql=await source('20261102_closed_evidence_storage_timeout.sql');
for(const name of ['current_app_role','current_user_active','has_company_access'])await db.exec(definition(authSql,name));
await db.exec(definition(await source('20261016_account_review_holds.sql'),'account_review_hold_access'));
const holdSql=await source('20261022_managed_account_review_holds.sql');
for(const name of ['account_review_hold_id','account_review_hold_for_case'])await db.exec(definition(holdSql,name));
await db.exec('revoke all on function account_review_hold_for_case(uuid) from public,anon;grant execute on function account_review_hold_for_case(uuid) to authenticated;');
const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.v;
const actor=async n=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[n?id(n):'']);await db.exec('set role authenticated');};
const read=caseId=>value('select account_review_hold_for_case($1) v',[caseId]);
const snapshot=async()=>{
 await db.exec('reset role');
 return value(`select jsonb_build_object(
 'cases',(select jsonb_agg(to_jsonb(e) order by id) from exceptions e),
 'runs',(select jsonb_agg(to_jsonb(r) order by id) from recon_runs r),
 'roles',(select jsonb_agg(to_jsonb(p) order by user_id) from app_profiles p),
 'access',(select jsonb_agg(to_jsonb(a) order by user_id,company) from user_company_access a),
 'holds',(select jsonb_agg(to_jsonb(h) order by id) from account_review_holds h),
 'controls',(select jsonb_agg(to_jsonb(c) order by hold_id) from account_review_hold_continuations c),
 'write_guard',pg_get_functiondef('account_review_hold_access(text)'::regprocedure),
 'acl',(select proacl::text from pg_proc where oid='account_review_hold_for_case(uuid)'::regprocedure)) v`);
};
await actor(2);
assert.equal(await value("select has_company_access('3NF') v"),true,'Lead already has general case/company access');
assert.equal(await value("select account_review_hold_access('3NF') v"),false,'Hold management remains separately scoped');
await assert.rejects(read(id(101)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Reproduce the drawer read failure');
const before=await snapshot(),migration=await source('20261218_case_hold_read_access.sql');
await db.exec(migration);await db.exec(migration);
for(const n of [1,2,3,5,6,7,8]){
 await actor(n);
 const held=await read(id(101));assert.equal(held.id,id(301));assert.equal(held.active,true);
 assert.equal(await read(id(102)),null,'Closed case without a hold remains readable, unchanged');
}
await actor(4);await assert.rejects(read(id(101)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Wrong-company ordinary user stays denied');
assert.equal(await read(id(103)),null,'The same ordinary user retains their original company');
await actor(9);await assert.rejects(read(id(101)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Inactive global role stays denied');
await actor(null);await assert.rejects(read(id(101)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Missing identity stays denied');
await actor(1);await assert.rejects(read(id(999)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Missing case stays denied');
await assert.rejects(read(id(104)),/ไม่มีสิทธิ์เคส\/บริษัท/,'Inactive company stays denied');
await db.exec('reset role;set role anon');await assert.rejects(read(id(101)),/permission denied/,'Anonymous RPC execution stays revoked');
await actor(2);assert.equal(await value("select account_review_hold_access('3NF') v"),false,'No new hold management grant');
assert.deepEqual(await snapshot(),before,'No case, run, role, assignment, hold, write guard or RPC privilege changed');
await db.close();
console.log('PASS case hold read access: reproduce 3NF lead failure; case-permission parity, wrong-company/inactive/anonymous denial, preserved write scopes, immutable cases/runs/assignments/holds, idempotent migration');
