import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {patchMailPullReceipts,lookupName,receiptSummaryCode,receiptLookupExpression} from '../scripts/patch-mail-pull-receipts.mjs';
const require=createRequire(import.meta.url),{mailPullReceipt,mailPullReceiptUrl}=require('../scripts/mail-pull-receipt.cjs');
const request={id:'00000000-0000-4000-8000-000000000001',source_email:'sender@example.test'};
const candidates=Array.from({length:5},(_,i)=>({json:{id:(1000000000000000n+BigInt(i)).toString(16).padStart(16,'0')}}));
const batches=candidates.map((c,i)=>({json:{id:'batch-'+i,gmail_message_id:c.json.id,source_email:request.source_email,status:'stored',file_count:[3,3,1,3,1][i],source_files:Array.from({length:[3,3,1,3,1][i]},(_,j)=>({id:`file-${i}-${j}`,file_name:`synthetic-${i}-${j}.txt`,size_bytes:40,storage_path:`synthetic/${i}/${j}`}))}}));
const original=JSON.stringify({request,candidates,batches});
const receipt=mailPullReceipt(request,candidates,batches);
assert.equal(receipt.status,'completed');assert.equal(receipt.found,5);assert.equal(receipt.imported,5);assert.equal(receipt.receipt.stored_file_count,11);assert.equal(receipt.receipt.intake_replayed,false);
const context=rows=>({$input:{all:()=>rows},$:name=>({'สร้างคำค้นย้อนหลัง':{first:()=>({json:{request}})},'แนบเลขคำขอ':{all:()=>candidates},'ส่งเมลย้อนหลังเข้า Workflow Live':{all:()=>[]}}[name])});
// A child workflow that emits no data must still reach one verified receipt.
const run=rows=>vm.runInNewContext('(function(){'+receiptSummaryCode+'})()',context(rows));
const emptyChild=run(batches)[0].json;assert.equal(emptyChild.found,5,'Never count the one empty child placeholder as one imported message');assert.equal(emptyChild.imported,5);
assert.equal(run([{json:batches.map(b=>b.json)}])[0].json.imported,5,'HTTP array and split-item responses use the same evidence');
assert.equal(mailPullReceipt(request,[...candidates,candidates[0]],batches).found,5,'Candidate repetitions do not inflate counts');
for(const rows of [batches.slice(1),[{json:{}}],batches.map((r,i)=>i? r:{json:{...r.json,file_count:4}}),[...batches,batches[0]],batches.map((r,i)=>i? r:{json:{...r.json,source_email:'other@example.test'}}),batches.map((r,i)=>i? r:{json:{...r.json,source_files:r.json.source_files.map((f,j)=>j?f:{...f,storage_path:''})}})]){
 const r=mailPullReceipt(request,candidates,rows);assert.equal(r.status,'error');assert(r.error);assert(r.imported<r.found,'Incomplete or duplicate evidence cannot be marked complete');
}
const dupFile=batches.map((r,i)=>i===1?{json:{...r.json,source_files:r.json.source_files.map((f,j)=>j?f:{...f,id:batches[0].json.source_files[0].id})}}:r);assert.equal(mailPullReceipt(request,candidates,dupFile).status,'error');
assert.equal(mailPullReceipt(request,candidates,batches,[{message:'subworkflow failed'}]).status,'error');
assert.equal(run([{json:{error:{message:'storage lookup unavailable'}}}])[0].json.status,'error');
const many=Array.from({length:20},(_,i)=>({json:{id:(2000000000000000n+BigInt(i)).toString(16).padStart(16,'0')}}));
const stored=many.map((r,i)=>({json:{...batches[2].json,id:'batch20-'+i,gmail_message_id:r.json.id,source_files:[{...batches[2].json.source_files[0],id:'file20-'+i}]}}));assert.equal(mailPullReceipt(request,many,stored).status,'partial','A full page is not evidence that the sender has no more messages');
assert.equal(mailPullReceipt(request,[],[]).status,'completed');
const url=mailPullReceiptUrl('https://example.test/',candidates);assert(url.includes('mail_batches?select='));assert(!url.includes('gmail.googleapis.com'));assert(url.endsWith('in.('+candidates.map(x=>x.json.id).join(',')+')'));
assert.equal(vm.runInNewContext(receiptLookupExpression.replace(/^={{\s*|\s*}}$/g,''),{$vars:{SUPABASE_URL:'https://example.test'},$:()=>({all:()=>candidates})}),url,'Serialized n8n URL expression uses the exact bounded message scope');
assert.throws(()=>mailPullReceiptUrl('https://example.test',[{json:{id:'id),evil.eq.true'}}]),/scope/);assert.throws(()=>mailPullReceiptUrl('https://example.test',[]),/No candidate/);
assert.equal(JSON.stringify({request,candidates,batches}),original,'Receipt verification never mutates source records');
const template=JSON.parse(fs.readFileSync('n8n/audit-mail-pull-queue.json'));
for(const path of [null,process.env.MAIL_PULL_LIVE_BEFORE].filter((x,i)=>i===0||x)){
 const before=path?JSON.parse(fs.readFileSync(path)):structuredClone(template),after=patchMailPullReceipts(before);
 assert.deepEqual(patchMailPullReceipts(after),after,'Patch is replay-safe');assert.deepEqual(after.settings,before.settings,'Published schedule/settings stay unchanged');
 const live=after.nodes.find(n=>n.name==='ส่งเมลย้อนหลังเข้า Workflow Live');assert.equal(live.alwaysOutputData,true);assert.equal(live.onError,'continueRegularOutput');
 const lookup=after.nodes.find(n=>n.name===lookupName);assert.equal(lookup.parameters.method||'GET','GET');assert.equal(lookup.alwaysOutputData,true);assert.equal(lookup.executeOnce,true,'A bounded all-message lookup must run once, not once per child output item');
 const withoutOnce=structuredClone(after);delete withoutOnce.nodes.find(n=>n.name===lookupName).executeOnce;assert.equal(patchMailPullReceipts(withoutOnce).nodes.find(n=>n.name===lookupName).executeOnce,true,'Existing receipt patch gains the execution-cardinality guard');
 assert.equal(after.connections[live.name].main[0][0].node,lookupName);assert.equal(after.connections[lookupName].main[0][0].node,'สรุปผลนำเข้า');
 for(const old of before.nodes)if(!['ส่งเมลย้อนหลังเข้า Workflow Live','สรุปผลนำเข้า','บันทึกใบรับผลดึง',lookupName].includes(old.name))assert.deepEqual(after.nodes.find(n=>n.name===old.name),old);
 const body=after.nodes.find(n=>n.name==='บันทึกใบรับผลดึง').parameters.jsonBody;const json=vm.runInNewContext(body.replace(/^={{\s*|\s*}}$/g,''),{$json:emptyChild});const finish=JSON.parse(json);assert.equal(finish.p_id,request.id);assert.equal(finish.p_found,5);assert.equal(finish.p_imported,5);assert.equal(finish.p_error,null);
 const error=mailPullReceipt(request,candidates,batches.slice(1));const failed=JSON.parse(vm.runInNewContext(body.replace(/^={{\s*|\s*}}$/g,''),{$json:error}));assert.equal(failed.p_status,'error');assert(failed.p_error);
 assert.doesNotMatch(JSON.stringify(after),/daily_recon_jobs|recon_runs|exceptions|manual_primary|close.*case|approve/i,'The mail receipt workflow has no reconciliation or case-writing path');
}
console.log('PASS mail pull receipts: empty child output, five stored messages/eleven files, actual registry counts, incomplete/error receipts, bounded IDs, unchanged inputs and replay-safe graph patch.');
