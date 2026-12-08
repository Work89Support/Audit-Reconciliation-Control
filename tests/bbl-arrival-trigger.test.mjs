import assert from 'node:assert/strict';import vm from 'node:vm';
import {patchResolver,patchIngest,arrivalGateCode,readyGateCode,patchReady,resolverId,earlyQueueUrl} from '../scripts/patch-bbl-arrival-trigger.mjs';
const resolver={nodes:[{id:'clock',name:'BBL มาช้า 11:00',type:'n8n-nodes-base.scheduleTrigger',parameters:{rule:{interval:[{field:'cronExpression',expression:'0 0 11 * * *'}]}}},{id:'manual',name:'ทดสอบ BBL มาช้าด้วยมือ',type:'n8n-nodes-base.manualTrigger',parameters:{}},{id:'queue',name:'Supabase: อ่าน BBL มาช้า',type:'n8n-nodes-base.httpRequest',credentials:{supabaseApi:{id:'SYNTHETIC'}},parameters:{url:'={{ $vars.SUPABASE_URL }}/rest/v1/rpc/pending_late_bbl_files',jsonBody:'SYNTHETIC'}},{id:'prepare',name:'เตรียมไฟล์ BBL มาช้า',type:'n8n-nodes-base.code',parameters:{jsCode:'SYNTHETIC PARSER'}},{id:'save',name:'Supabase: ปิดเฉพาะเคส BBL ที่ตรง 1:1',type:'n8n-nodes-base.httpRequest',parameters:{url:'SYNTHETIC EXACT GUARDED RPC'}}],connections:{'BBL มาช้า 11:00':{main:[[{node:'Supabase: อ่าน BBL มาช้า',type:'main',index:0}]]},'ทดสอบ BBL มาช้าด้วยมือ':{main:[[{node:'Supabase: อ่าน BBL มาช้า',type:'main',index:0}]]},'Supabase: อ่าน BBL มาช้า':{main:[[{node:'เตรียมไฟล์ BBL มาช้า',type:'main',index:0}]]}},settings:{timezone:'Asia/Bangkok'}};
const original=structuredClone(resolver),patched=patchResolver(resolver);assert.deepEqual(resolver,original);assert.deepEqual(patchResolver(patched),patched);
for(const n of resolver.nodes){const x=structuredClone(patched.nodes.find(x=>x.id===n.id));if(n.id==='queue'){assert.equal(x.parameters.url,earlyQueueUrl);x.parameters.url=n.parameters.url;}assert.deepEqual(x,n);}
for(const [name,conn] of Object.entries(resolver.connections))assert.deepEqual(patched.connections[name],conn);
assert.equal(patched.nodes.filter(n=>n.type.endsWith('scheduleTrigger')).length,1);assert.deepEqual(patched.settings,resolver.settings);
const received=patched.nodes.find(n=>n.name==='Supabase: อ่าน BBL ที่รับวันนี้');assert.deepEqual(received.credentials,resolver.nodes[2].credentials);assert.match(received.parameters.url,/pending_received_late_bbl_files$/);
const ingest={nodes:[{id:'trigger',name:'Gmail trigger',type:'n8n-nodes-base.gmailTrigger',parameters:{pollTimes:{item:[{value:10,unit:'minutes'}]}}},{id:'commit',name:'Supabase: อัปเดตสถานะเมล',type:'n8n-nodes-base.httpRequest',parameters:{method:'PATCH'}},{id:'label',name:'Gmail: ติด label ingested',type:'n8n-nodes-base.gmail',parameters:{operation:'addLabels'}}],connections:{'Supabase: อัปเดตสถานะเมล':{main:[[{node:'Gmail: ติด label ingested',type:'main',index:0}]]}},settings:{}};
const live=patchIngest(ingest);assert.deepEqual(patchIngest(live),live);for(const n of ingest.nodes)assert.deepEqual(live.nodes.find(x=>x.id===n.id),n);assert.equal(live.connections['Supabase: อัปเดตสถานะเมล'].main[0][0].node,'Gmail: ติด label ingested');assert.equal(live.connections['Supabase: อัปเดตสถานะเมล'].main[0].length,2);
const call=live.nodes.find(n=>n.type==='n8n-nodes-base.executeWorkflow');assert.equal(call.parameters.workflowId.value,resolverId);assert.equal(call.parameters.options.waitForSubWorkflow,false);assert.equal(call.onError,'continueRegularOutput');
const file=(company='AT4',kind='stm_pdf',file_name='AT4_STM_BBL_SYNTHETIC.pdf')=>({company,kind,file_name});
function gate(hour,files){return vm.runInNewContext('(function(){'+arrivalGateCode+'})()',{$now:{setZone:z=>{assert.equal(z,'Asia/Bangkok');return {hour};}},$:name=>{assert.equal(name,'เดาชนิดไฟล์และตั้ง path');return {all:()=>files.map(json=>({json}))};}});}
assert.equal(gate(10,[file(),file('SK8')]).length,1,'one downstream call per completed batch');
for(const hour of [11,12,23])assert.equal(gate(hour,[file()]).length,0,'after 11 retains existing fallback only');
for(const f of [file('MR9'),file('AT4','doc_clarify'),file('AT4','stm_pdf','AT4_SCB.pdf'),file('AT4','stm_pdf','AT4_BBL.docx')])assert.equal(gate(9,[f]).length,0);
for(const hour of [0,3,8,10])assert.equal(gate(hour,[file()]).length,1);
console.log('PASS BBL arrival graph: after source registration only, no idle polling, 11:00 fallback and main worker unchanged, allowlisted asynchronous resolver call, Thai cutoff, unrelated files ignored and idempotent patching');

const worker={nodes:[{id:'finish',name:'Supabase: ปิดงานสำเร็จ',type:'n8n-nodes-base.httpRequest',parameters:{url:'SYNTHETIC finish_daily_recon_job'}},{id:'end',name:'จบรอบ Worker',type:'n8n-nodes-base.code',parameters:{jsCode:'SYNTHETIC ORIGINAL RETURN'}}],connections:{'Supabase: ปิดงานสำเร็จ':{main:[[{node:'จบรอบ Worker',type:'main',index:0}]]}},settings:{executionOrder:'v1'}};
const ready=patchReady(worker);assert.deepEqual(patchReady(ready),ready);for(const n of worker.nodes)assert.deepEqual(ready.nodes.find(x=>x.id===n.id),n);assert.deepEqual(ready.settings,worker.settings);assert.equal(ready.connections['Supabase: ปิดงานสำเร็จ'].main[0][0].node,'รอบหลักพร้อมก่อน 11:00?');
const readyGate=(hour,company,id='SYNTHETIC')=>vm.runInNewContext('(function(){'+readyGateCode+'})()',{$now:{setZone:()=>({hour})},$:()=>({first:()=>({json:{id,company,business_date:'SYNTHETIC DATE'}})})});
for(const hour of [0,10,11,23])for(const co of ['3XB','AT4','FR8','MC8','MR9','PS8','SK8','UFABET7M','UR9']){
 const output=readyGate(hour,co);assert.equal(output.length,1,'A successful company must never return zero control items');
 const eligible=hour<11&&['AT4','SK8'].includes(co);assert.equal(output[0].json.check_received_bbl,eligible);
 let node='รอบหลักพร้อมก่อน 11:00?',visits=[],calls=0;
 while(node!=='จบรอบ Worker'){
  assert(!visits.includes(node),'No loop or duplicate final receipt');visits.push(node);
  if(node==='เริ่ม BBL หลังรอบหลักพร้อม')calls++;
  const port=node==='ต้องเรียก BBL ก่อนคืนผล?'?(eligible?0:1):0;
  const edges=ready.connections[node].main[port];assert.equal(edges.length,1);node=edges[0].node;
 }
 assert.equal(calls,eligible?1:0);assert.equal(node,'จบรอบ Worker','The original return must be last for every company/hour');
}
assert.equal(readyGate(10,'AT4',null)[0].json.check_received_bbl,false);
assert.equal(ready.nodes.find(n=>n.name==='เริ่ม BBL หลังรอบหลักพร้อม').parameters.options.waitForSubWorkflow,false);
console.log('PASS BBL base-ready event: both IF paths finish at the original return exactly once; all nine company/hour receipts survive; only eligible AT4/SK8 call the asynchronous resolver');
