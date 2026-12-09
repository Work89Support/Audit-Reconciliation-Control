import assert from 'node:assert/strict';
import vm from 'node:vm';
import { intakeIds, patchActiveBblIntake, verifyBblIntake, verifyBblIntakeCoverage, arrivalGateCode } from '../scripts/patch-bbl-active-intake.mjs';

const edge = node => ({node, type:'main', index:0});
const fixture = id => ({id, active:true, settings:{timezone:'Asia/Bangkok'}, nodes:[
  {name:'เดาชนิดไฟล์และตั้ง path',type:'n8n-nodes-base.code',parameters:{jsCode:'return $input.all();'}},
  {name:'Supabase: อัปเดตสถานะเมล',type:'n8n-nodes-base.httpRequest',parameters:{url:'={{ $vars.SUPABASE_URL }}/rest/v1/mail_batches'},credentials:{supabaseApi:{id:'fixture'}}},
  {name:'Gmail: ติด label ingested',type:'n8n-nodes-base.gmail',parameters:{operation:'addLabels'}}
],connections:{'Supabase: อัปเดตสถานะเมล':{main:[[edge('Gmail: ติด label ingested')]]}}});
const route = (id, target, name='ส่งเข้า Workflow Live') => ({id,nodes:[{name,type:'n8n-nodes-base.executeWorkflow',parameters:{workflowId:{value:target},options:{waitForSubWorkflow:true}}}]});

const intakes = intakeIds.map(id => {
  const original = fixture(id), saved = structuredClone(original), patched = patchActiveBblIntake(original);
  assert.deepEqual(original, saved, 'Input export stays unchanged');
  assert.deepEqual(patched.nodes.slice(0,original.nodes.length), original.nodes, 'Every original financial/storage/mail node stays unchanged');
  assert.deepEqual(patched.settings, original.settings);
  assert.equal(patched.active, true);
  assert.equal(patched.nodes.length, original.nodes.length+2);
  assert.deepEqual(patched.connections['Supabase: อัปเดตสถานะเมล'].main[0][0], original.connections['Supabase: อัปเดตสถานะเมล'].main[0][0]);
  assert.deepEqual(patchActiveBblIntake(patched), patched, 'Installing twice cannot duplicate the event');
  return patched;
});
const routes = [route('registry-poller',intakeIds[0]),route('manual-mail-pull',intakeIds[0],'ส่งเมลย้อนหลังเข้า Workflow Live'),route('round-intake',intakeIds[1])];
assert.equal(verifyBblIntakeCoverage(routes,intakes).length,3);
assert.throws(()=>verifyBblIntakeCoverage(routes,[fixture(intakeIds[0]),intakes[1]]),/Missing arrival hook/, 'Patching only the unused v3 must fail coverage');
assert.throws(()=>verifyBblIntakeCoverage(routes,[intakes[1]]),/Missing exported target/);
assert.throws(()=>patchActiveBblIntake(fixture('unverified-copy')),/Unverified/);
const drifted = structuredClone(intakes[0]);
drifted.nodes.at(-1).parameters.workflowId.value = 'other-worker';
assert.throws(()=>patchActiveBblIntake(drifted));
const disconnected = structuredClone(intakes[0]);
disconnected.connections['Supabase: อัปเดตสถานะเมล'].main[0].pop();
assert.throws(()=>verifyBblIntake(disconnected),/successful source registration/);

function gate(hour, files) {
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(function(){${arrivalGateCode}})()`, {
    $now:{setZone:zone=>{assert.equal(zone,'Asia/Bangkok');return {hour};}},
    $:name=>{assert.equal(name,'เดาชนิดไฟล์และตั้ง path');return {all:()=>files.map(json=>({json}))};}
  })));
}
const received = company => ({company,kind:'stm_pdf',file_name:`${company}_STM_BBL_sample.pdf`});
assert.deepEqual(gate(9,[received('AT4'),received('SK8')]),[{json:{reason:'received-bbl-before-11',companies:['AT4','SK8']}}]);
assert.equal(gate(10,[received('AT4'),received('AT4')]).length,1,'One resolver call per registered batch');
assert.deepEqual(gate(11,[received('AT4')]),[],'Keep 11:00 fallback');
assert.deepEqual(gate(9,[received('3XB')]),[]);
assert.deepEqual(gate(9,[{...received('AT4'),kind:'doc_clarify'}]),[]);
assert.deepEqual(gate(9,[{...received('AT4'),file_name:'AT4_STM_SCB_sample.pdf'}]),[]);
console.log('PASS active intake BBL arrival: both verified targets, actual caller coverage, source-registration order, unchanged original nodes, fail-closed drift, idempotency and Thai cutoff');
