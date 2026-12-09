// Patch only verified live intake IDs, then audit every caller's real target.
// Workflow exports contain credentials and must remain outside the repository.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { arrivalGateCode, ingestBundle, patchIngest, resolverId } from './patch-bbl-arrival-trigger.mjs';

export const intakeIds = ['zx7rCfldWHMkKJCf', 'dYdOhdPijqIPLdRd'];
const finish = 'Supabase: อัปเดตสถานะเมล';
const classifier = 'เดาชนิดไฟล์และตั้ง path';
const callerNames = ['ส่งเข้า Workflow Live', 'ส่งเมลย้อนหลังเข้า Workflow Live'];
const targetId = node => node.parameters.workflowId?.value ?? node.parameters.workflowId;

export function verifyBblIntake(workflow) {
  assert.ok(intakeIds.includes(workflow.id), 'Unverified intake workflow ID');
  const expected = ingestBundle();
  for (const node of expected.nodes) {
    const actual = workflow.nodes.find(n => n.name === node.name);
    assert.ok(actual, `Missing arrival hook in intake ${workflow.id}: ${node.name}`);
    assert.ok(!actual.disabled, 'Arrival hook must be enabled');
    assert.equal(actual.type, node.type);
    assert.deepEqual(actual.parameters, node.parameters);
    if (node.onError) assert.equal(actual.onError, node.onError);
  }
  assert.equal(targetId(expected.nodes[1]), resolverId);
  assert.ok(workflow.connections[finish]?.main?.[0]?.some(e => e.node === expected.nodes[0].name),
    'Arrival hook must run after successful source registration');
  assert.deepEqual(workflow.connections[expected.nodes[0].name], expected.connections[expected.nodes[0].name]);
  return true;
}

export function patchActiveBblIntake(workflow) {
  assert.ok(intakeIds.includes(workflow.id), 'Unverified intake workflow ID');
  assert.ok(workflow.nodes.some(n => n.name === classifier && n.type === 'n8n-nodes-base.code'));
  assert.ok(workflow.nodes.some(n => n.name === finish));
  const hookNames = ingestBundle().nodes.map(n => n.name);
  if (workflow.nodes.some(n => hookNames.includes(n.name))) {
    verifyBblIntake(workflow); // Reject partially installed or drifted hooks.
    return structuredClone(workflow);
  }
  const out = patchIngest(workflow);
  verifyBblIntake(out);
  return out;
}

export function verifyBblIntakeCoverage(routes, intakes) {
  assert.ok(routes.length, 'Provide the actual live callers, not display names');
  return routes.flatMap(route => {
    assert.ok(route.id, 'Caller requires a verified ID');
    const calls = route.nodes.filter(n => callerNames.includes(n.name));
    assert.ok(calls.length, `No live-intake call found in ${route.id}`);
    return calls.map(call => {
      assert.equal(call.type, 'n8n-nodes-base.executeWorkflow');
      assert.ok(!call.disabled, 'Live-intake call must be enabled');
      const id = targetId(call);
      const intake = intakes.find(w => w.id === id);
      assert.ok(intake, `Missing exported target ${id} from caller ${route.id}`);
      verifyBblIntake(intake);
      return { caller: route.id, target: id };
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [input, output, bundlePath] = process.argv.slice(2);
  assert.ok(input && output, 'Usage: node scripts/patch-bbl-active-intake.mjs PRIVATE_INPUT PRIVATE_OUTPUT [PRIVATE_BUNDLE]');
  const workflow = JSON.parse(fs.readFileSync(input, 'utf8'));
  fs.writeFileSync(output, JSON.stringify(patchActiveBblIntake(workflow), null, 2) + '\n');
  if (bundlePath) fs.writeFileSync(bundlePath, JSON.stringify(ingestBundle(), null, 2) + '\n');
}

export { arrivalGateCode };
