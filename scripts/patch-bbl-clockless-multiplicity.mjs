// Change only the reviewed Engine ambiguity guard in current worker exports.
// Preserve private modules, orchestration, credentials, triggers and settings.
import assert from 'node:assert/strict';import fs from 'node:fs';import {fileURLToPath} from 'node:url';
const before='    const sameCompany = (s, b) => String(s.subco || s.company || "").toUpperCase() === String(b.subco || b.company || "").toUpperCase()\n      && celoxIdentityMatches(s, b) && monopayIdentityMatches(s, b) && threeXbNewProviderIdentityMatches(s, b);';
const engine=fs.readFileSync(new URL('../engine.js',import.meta.url),'utf8');
const start=engine.indexOf('    // bbl_clockless_multiplicity_v1:'),end=engine.indexOf('    const plausibleTmnOcrAmount',start);
assert.ok(start>=0&&end>start);const after=engine.slice(start,end).trimEnd();
export function patchBblCode(code){if(!code.includes('const Engine ='))return code;if(code.includes('bbl_clockless_multiplicity_v1'))return code;assert.equal(code.split(before).length-1,1,'BBL same-company guard anchor drift');return code.replace(before,after);}
export function patchBblWorkflow(workflow){const result=structuredClone(workflow);let count=0;for(const node of result.nodes||[]){if(!['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(node.name))continue;if(typeof node.parameters?.jsCode!=='string'||!node.parameters.jsCode.includes('const Engine ='))continue;node.parameters.jsCode=patchBblCode(node.parameters.jsCode);count++;}assert.equal(count,2,'Expected two Engine module nodes');return result;}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const path of process.argv.slice(2)){let text=fs.readFileSync(path,'utf8');const source=JSON.parse(text),patched=patchBblWorkflow(source);source.nodes.forEach((n,i)=>{if(n.parameters?.jsCode!==patched.nodes[i].parameters?.jsCode)text=text.split(JSON.stringify(n.parameters.jsCode)).join(JSON.stringify(patched.nodes[i].parameters.jsCode));});fs.writeFileSync(path,text);}
