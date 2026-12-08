// Add arrival and successful-base events to the dedicated BBL resolver.
// Private workflow exports are inputs only; never publish those exports.
import assert from 'node:assert/strict';import fs from 'node:fs';import {fileURLToPath} from 'node:url';
export const resolverId='SvpSlxpjClQLXnWx';
export const earlyQueueUrl="={{ $vars.SUPABASE_URL }}/rest/v1/rpc/{{ $now.setZone('Asia/Bangkok').hour < 11 ? 'pending_received_late_bbl_files' : 'pending_late_bbl_files' }}";
export const arrivalGateCode=`// Run once after all source files have been stored and registered.
const now=$now.setZone('Asia/Bangkok');
if(now.hour>=11)return [];
const files=$('เดาชนิดไฟล์และตั้ง path').all().map(item=>item.json);
const eligible=files.filter(f=>['AT4','SK8'].includes(f.company)&&f.kind==='stm_pdf'
 &&/BBL|ธนาคารกรุงเทพ/i.test(String(f.file_name||''))&&/\\.pdf$/i.test(String(f.file_name||'')));
if(!eligible.length)return [];
return [{json:{reason:'received-bbl-before-11',companies:[...new Set(eligible.map(f=>f.company))]}}];`;
export function resolverBundle(w){
 const template=w.nodes.find(n=>n.name==='Supabase: อ่าน BBL มาช้า');assert.ok(template);
 const trigger={id:'received-bbl-trigger-20261207',name:'รับ BBL หลังลงทะเบียนไฟล์',type:'n8n-nodes-base.executeWorkflowTrigger',typeVersion:1.1,position:[-20,-120],parameters:{inputSource:'passthrough',returnOutput:'allRuns'}};
 const queue=structuredClone(template);queue.id='received-bbl-queue-20261207';queue.name='Supabase: อ่าน BBL ที่รับวันนี้';queue.position=[240,-120];queue.parameters.url='={{ $vars.SUPABASE_URL }}/rest/v1/rpc/pending_received_late_bbl_files';
 return {nodes:[trigger,queue],connections:{[trigger.name]:{main:[[{node:queue.name,type:'main',index:0}]]},[queue.name]:{main:[[{node:'เตรียมไฟล์ BBL มาช้า',type:'main',index:0}]]}}};
}
export function ingestBundle(){return {nodes:[{id:'received-bbl-gate-20261207',name:'มี BBL ใหม่ก่อน 11:00?',type:'n8n-nodes-base.code',typeVersion:2,position:[1840,700],parameters:{jsCode:arrivalGateCode}},{id:'received-bbl-call-20261207',name:'เริ่ม BBL ที่รับแล้วทันที',type:'n8n-nodes-base.executeWorkflow',typeVersion:1.2,position:[2100,700],parameters:{workflowId:{__rl:true,value:resolverId,mode:'id'},workflowInputs:{mappingMode:'defineBelow',value:{},matchingColumns:[],schema:[],attemptToConvertTypes:false,convertFieldsToString:true},options:{waitForSubWorkflow:false}},onError:'continueRegularOutput'}],connections:{'มี BBL ใหม่ก่อน 11:00?':{main:[[{node:'เริ่ม BBL ที่รับแล้วทันที',type:'main',index:0}]]}}};}
// A BBL can arrive while its main company run is still running. This
// completion event retries only the dedicated received-file queue after the
// successful base result, without waiting for or rerunning another company.
export const readyGateCode=`const now=$now.setZone('Asia/Bangkok');
const job=$('Supabase: จองหนึ่งงาน').first().json;
// Always emit one control item. A zero-output branch must never replace the
// original worker receipt and make the parent dispatcher stop draining.
return [{json:{check_received_bbl:!!job.id&&now.hour<11&&['AT4','SK8'].includes(job.company)}}];`;
export function readyBundle(){
 const b=ingestBundle(),gate={id:'received-bbl-ready-gate-20261207',name:'รอบหลักพร้อมก่อน 11:00?',type:'n8n-nodes-base.code',typeVersion:2,position:[4000,1100],parameters:{jsCode:readyGateCode}};
 const call=b.nodes[1];call.id='received-bbl-ready-call-20261207';call.name='เริ่ม BBL หลังรอบหลักพร้อม';call.position=[4480,1000];
 const condition={id:'received-bbl-ready-if-20261208',name:'ต้องเรียก BBL ก่อนคืนผล?',type:'n8n-nodes-base.if',typeVersion:2.2,position:[4240,1100],parameters:{conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},conditions:[{id:'received-bbl-ready-condition',leftValue:'={{ $json.check_received_bbl === true }}',rightValue:true,operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'},options:{}}};
 const edge=node=>({node,type:'main',index:0});return {nodes:[gate,call,condition],connections:{[gate.name]:{main:[[edge(condition.name)]]},[condition.name]:{main:[[edge(call.name)],[edge('จบรอบ Worker')]]},[call.name]:{main:[[edge('จบรอบ Worker')]]}}};
}
export function patchReady(w){
 const out=structuredClone(w),source=out.nodes.find(n=>n.name==='Supabase: ปิดงานสำเร็จ');assert.ok(source);assert.ok(out.nodes.some(n=>n.name==='จบรอบ Worker'));
 const b=readyBundle();for(const n of b.nodes){const existing=out.nodes.find(x=>x.name===n.name);if(existing){if(n.type==='n8n-nodes-base.code')existing.parameters.jsCode=n.parameters.jsCode;}else out.nodes.push(n);}
 const old=out.connections[source.name].main[0];assert.ok(old.every(x=>['จบรอบ Worker',b.nodes[0].name].includes(x.node)),'Unexpected finish branch; review manually');
 out.connections[source.name].main[0]=[{node:b.nodes[0].name,type:'main',index:0}];Object.assign(out.connections,b.connections);return out;
}
export function patchResolver(w){const out=structuredClone(w),queue=out.nodes.find(n=>n.name==='Supabase: อ่าน BBL มาช้า');assert.ok(queue);queue.parameters.url=earlyQueueUrl;const bundle=resolverBundle(w);for(const n of bundle.nodes)if(!out.nodes.some(x=>x.name===n.name))out.nodes.push(n);Object.assign(out.connections,bundle.connections);return out;}
export function patchIngest(w){const out=structuredClone(w),source=out.nodes.find(n=>n.name==='Supabase: อัปเดตสถานะเมล');assert.ok(source);const b=ingestBundle();for(const n of b.nodes)if(!out.nodes.some(x=>x.name===n.name))out.nodes.push(n);Object.assign(out.connections,b.connections);const branches=out.connections[source.name].main[0];if(!branches.some(x=>x.node===b.nodes[0].name))branches.push({node:b.nodes[0].name,type:'main',index:0});return out;}
if(process.argv[1]===fileURLToPath(import.meta.url)){const [resolver,ingest,dir,ready]=process.argv.slice(2);assert.ok(resolver&&ingest&&dir);fs.mkdirSync(dir,{recursive:true});for(const [tag,path,patch,bundle] of [['resolver',resolver,patchResolver,resolverBundle],['ingest',ingest,patchIngest,ingestBundle],...(ready?[['ready',ready,patchReady,readyBundle]]:[])]){fs.writeFileSync(dir+'/'+tag+'-after.json',JSON.stringify(patch(JSON.parse(fs.readFileSync(path,'utf8'))),null,2)+'\n');fs.writeFileSync(dir+'/'+tag+'-bundle.json',JSON.stringify(bundle(JSON.parse(fs.readFileSync(path,'utf8'))),null,2));}}
