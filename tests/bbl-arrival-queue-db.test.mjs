import assert from 'node:assert/strict';import fs from 'node:fs/promises';
const {PGlite}=await import(process.argv[2]||'@electric-sql/pglite');const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role;
create table mail_batches(id uuid,received_at timestamptz);
create table source_files(id uuid,batch_id uuid,created_at timestamptz);
create table synthetic_pending(id uuid,job_id uuid,file_name text,storage_path text,kind text,company text,business_date date,checksum text,size_bytes bigint,eligible boolean);
create function pending_late_bbl_files(p_limit integer) returns table(id uuid,job_id uuid,file_name text,storage_path text,kind text,company text,business_date date,checksum text,size_bytes bigint) language sql stable as $$select id,job_id,file_name,storage_path,kind,company,business_date,checksum,size_bytes from synthetic_pending where eligible order by file_name limit p_limit$$;`);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=(await db.query("select date_trunc('day',now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok' t")).rows[0].t;
for(let n=1;n<=6;n++){
 const arrival=new Date(new Date(now).getTime()+(n===1?-1000:n===6?86400000:1));
 await db.query('insert into mail_batches values($1,$2)',[id(n),arrival]);await db.query('insert into source_files values($1,$1,$2)',[id(n),arrival]);
 await db.query("insert into synthetic_pending values($1,$1,$2,'SYNTHETIC','stm_pdf',$3,current_date,null,100,$4)",[id(n),'FILE-'+n,n===3?'MR9':n===2?'AT4':'SK8',n!==4]);
}
const sql=await fs.readFile(new URL('../supabase/20261207_received_late_bbl_queue.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
const read=async(limit=20)=>(await db.query('select * from pending_received_late_bbl_files($1)',[limit])).rows;
const before=(await db.query('select jsonb_agg(to_jsonb(p)) v from synthetic_pending p')).rows[0].v;
assert.deepEqual((await read()).map(x=>x.id),[id(2),id(5)],'only today received AT4/SK8 files already eligible in existing queue');
assert.equal((await read(1)).length,1);assert.equal((await read(0)).length,1);
for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(read(),/permission denied/);await db.exec('reset role');}
await db.exec('set role service_role');assert.equal((await read()).length,2);await db.exec('reset role');
assert.deepEqual((await db.query('select jsonb_agg(to_jsonb(p)) v from synthetic_pending p')).rows[0].v,before);
assert.equal((await db.query('select * from pending_late_bbl_files(100)')).rows.length,5,'11:00 fallback eligibility unchanged');
await db.close();console.log('PASS received BBL queue: Thailand day boundaries, old/future files excluded, base eligibility retained, permissions, repeated install and zero business writes');
