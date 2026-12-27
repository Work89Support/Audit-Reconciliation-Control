// Install AMB modules in existing workers without replacing their graph/settings.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const source=name=>fs.readFileSync(new URL(name,root),'utf8');
const between=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a);assert(a>=0&&b>a,'AMB source boundary changed');return text.slice(a,b);};
function install(code,before,after){
  if(code.includes(after))return code;
  assert.equal(code.split(before).length-1,1,'AMB anchor drifted: '+before.slice(0,100));
  return code.replace(before,after);
}
// Transplant only AMB additions. Production-specific aliases, registrations,
// parser recovery code and unrelated company rules remain byte-for-byte intact.
export function patchAmbRuntime(code){
  const formats=source('formats.js'),registry=source('registry.js'),engine=source('engine.js');
  const ambSpecs=between(formats,'    {\n      code: "bo_amb",','    {\n      code: "bo_transaction_export",');
  if(code.includes('    {\n      code: "bo_amb",')){
    const old=between(code,'    {\n      code: "bo_amb",','    {\n      code: "bo_transaction_export",');
    assert(old===ambSpecs||new Set(['7963be8cb5ae8a1f5dd790caa64bc2e3f443dac37ed02b52940d7ef9880de078','a1c2af96e4e278971587d5e9beef835a093d26773ad9e130cba1d0cfabe66ab1']).has(createHash('sha256').update(old).digest('hex')),'AMB BO specs drifted');
    code=code.replace(old,ambSpecs);
  }else code=install(code,'  const SPECS = [','  const SPECS = [\n'+ambSpecs);
  code=install(code,'if (spec.need.every((w) => hasHeader(cells, w))) {','if (spec.need.every((w) => spec.exact ? cells.includes(norm(w)) : hasHeader(cells, w))) {');
  const parseStart='    const f = detect(rows) || detectPM(rows);';
  const parseEnd='    const out = {';
  const ambParse=between(formats,parseStart,parseEnd);
  if(code.includes(parseStart)){
    const old=between(code,parseStart,parseEnd);
    assert(old===ambParse||old==='    const f = detect(rows) || detectPM(rows);\n    if (!f) return null;\n    const company = companyOf(fileName);\n','AMB BO parse guard drifted');
    code=code.replace(old,ambParse);
  }
  code=install(code,'"updatetime", "วันเวลาอัพเดต"','"updatetime", "updateddate", "updatedate", "วันเวลาอัพเดต"');
  code=install(code,'  const canonicalPm = (ch) => {','  const canonicalPm = (ch) => {\n'+formats.split('  const canonicalPm = (ch) => {\n')[1].split('\n')[0]);
  const companyHeader=between(code,'  function companyOf(fileName) {','  const OK_STATUS');
  code=code.replace(companyHeader,companyHeader.replace('(3XBET|3XB|3X|AT4|','(3NF|3XBET|3XB|3X|AT4|'));
  for(const marker of ['  function pmProviderOf(fileName) {','  function subcoOf(fileName, title) {'])
    code=install(code,marker,marker+'\n'+formats.split(marker+'\n')[1].split('\n')[0]);
  const helpers=between(formats,'  // AMB exports phone-based member IDs','  const ROW = {');
  if(code.includes('  // AMB exports phone-based member IDs')){
    const existing=between(code,'  // AMB exports phone-based member IDs','  const ROW = {');
    assert(existing===helpers||new Set(['f3d73988e5a5bb0ebe6aeaf53f68c3cbf86270a14657f76a94ec9c0841c99be0','36255071fcbbb648cfe52f8c9ca8c1269a47979399ff855ad8a3c4a62bf5626e','91222be62d5da44e1df5aec73b453c10171952859c510628941462844c741696']).has(createHash('sha256').update(existing).digest('hex')),'AMB format helpers drifted');
    code=code.replace(existing,helpers);
  }else code=install(code,'  const ROW = {',helpers+'  const ROW = {');
  const ambBo=between(formats,'    bo_amb(','    bo_transaction_export(');
  if(code.includes('    bo_amb(')){
    const old=between(code,'    bo_amb(','    bo_transaction_export(');
    assert(old===ambBo||new Set(['64225df4dae44692bc043563cd784d0b06823253026dfb7227035ef84d42d757','004d4fd635ce63e415a5b3d7a4e2d783ee714b99fd471610424dc342455b2496','c0c90303f1022dd7f1950e8e54f4cca7b7a593337e4baf986ca64c1c0c994c8a','c90432e7aef7a49932f660285c0a553971c4ae66a0e4f2b0a38f4bad176ae692']).has(createHash('sha256').update(old).digest('hex')),'AMB BO format drifted');
    code=code.replace(old,ambBo);
  }else code=install(code,'  const ROW = {\n','  const ROW = {\n'+ambBo);
  const provider='    pm_provider(f, r, i, company, drop, fileDir, meta) {';
  code=install(code,provider,provider+'\n'+formats.split(provider+'\n')[1].split('\n')[0]);
  code=install(code,'merge, xbInformationCategory };','merge, xbInformationCategory, resolveAmbAccounts, ambMissingBoDirections };');
  code=install(code,'  const TITLE_RE',between(registry,'  // AMB provider aliases','  const TITLE_RE')+'  const TITLE_RE');
  code=install(code,'  const PM_KW = {','  const PM_KW = { thpay:"ASKMEPAY", askmepay:"ASKMEPAY",');
  const direction='    const direction = dirOf(fileName);';
  code=install(code,direction,direction+'\n'+between(registry,'    // Read a new AMB account','    if (pm){'));
  const reconcile='  async function reconcile(stmRecords, boRecords, settings, masterAccounts, onProgress) {';
  code=install(code,reconcile,reconcile+'\n'+engine.split(reconcile+'\n')[1].split('\n')[0]);
  const identity='    const identityCandidate = (s, b) => {';
  const ambStart='    // AMB has its own two/three-point policy.';
  const ambBlock=between(engine,ambStart,identity);
  if(code.includes(ambStart)){
    const existing=between(code,ambStart,identity);
    const known=new Set(['e6c940923eef6812607867634919ceb92aa2329f16a9b66b2db8e80fca0d9ef6','edf043a529da881ea8b70ded33ca32f284afc20ca345f645046409d5d82b5e3f','30c4f15ba3e1e57db7fa65443c5d0b3417b99e2a245ee66a1bc4582b4d49d918','57715bce9f0bcf0aa987d5831adf0df8851ba1c0765f9753e90a7ad82179193b','30c6c94f9aa84a18d27f7f7d98bc0dc7e70ce18ccdb1b405697903b20eb82760','16746b6e7432c7d25a21cf77457e7bb843e73a7300cf72b095c1964ed794d659']);
    assert(existing===ambBlock || known.has(createHash('sha256').update(existing).digest('hex')),'AMB matching policy drifted');
    code=code.replace(existing,ambBlock);
  }else code=install(code,identity,ambBlock+identity);
  code=install(code,identity,identity+'\n      if (isAmb(s) || isAmb(b)) return false;');
  const dir='    const dirOK = (s, b) => {';
  code=install(code,dir,dir+'\n      if (isAmb(s) || isAmb(b)) return false;');
  const matched='        if (internalTransferMatched.has(s)) return;';
  code=install(code,matched,matched+'\n        if (ambMatched.has(s)) return;');
  code=install(code,'const rescueEligible = (s, b) => sameCompany(s, b)','const rescueEligible = (s, b) => !isAmb(s) && !isAmb(b) && sameCompany(s, b)');
  const truth='      const truth = masterBank.get(m.s.account);';
  code=install(code,truth,'      if (m.ambMatch) return; // AMB uses the requested two/three fields only.\n'+truth);
  const evidence='          ? { catpayTimeToleranceSec: catpayTimeTolerance(m.s.direction) } : {}),';
  const ambEvidence=between(engine,'        ...(m.ambMatch ? {ambMatched:true,ambPolicy:', '        company: m.b.company');
  const oldEvidence="        ...(m.ambMatch ? {ambMatched:true,ambPolicy:'3nf-amb-v1'} : {}),\n";
  if(code.includes(oldEvidence))code=code.replace(oldEvidence,ambEvidence);
  const v2Evidence="        ...(m.ambMatch ? {ambMatched:true,ambPolicy:m.s.isPmChannel?'3nf-amb-pm-3h-v2':'3nf-amb-v1',\n          ambTimeToleranceSec:m.s.isPmChannel?10800:Number(m.s.direction==='withdraw'?settings.toleranceWithdraw:settings.toleranceDeposit)} : {}),\n";
  if(code.includes(v2Evidence))code=code.replace(v2Evidence,ambEvidence);
  const v3Evidence="        ...(m.ambMatch ? {ambMatched:true,ambPolicy:m.s.isPmChannel?'3nf-amb-pm-3h-v2':m.ambBankBatch?'3nf-amb-bank-batch-v3':'3nf-amb-v1',\n          ambTimeToleranceSec:m.s.isPmChannel?10800:Number(m.s.direction==='withdraw'?settings.toleranceWithdraw:settings.toleranceDeposit),\n          ...(m.ambBankBatch?{ambBankBatch:true,ambBankTailProof:m.ambBankTailProof,ambBankGroup:m.ambBankGroup}:{})} : {}),\n";
  if(code.includes(v3Evidence))code=code.replace(v3Evidence,ambEvidence);
  if(code.includes('        ...(m.ambMatch ? {ambMatched:true,ambPolicy:')&&!code.includes(ambEvidence)){
    const old=between(code,'        ...(m.ambMatch ? {ambMatched:true,ambPolicy:', '        company: m.b.company');
    assert(new Set(['1634c39b70a8e7f2d5ae964228b7e8ec772ae28b7a78a4ebbfbfe39cbd2e29a3','6c335badd17022f2c741db7cd6797bab17ca59bf56d35f401aee7793fb486f44']).has(createHash('sha256').update(old).digest('hex')),'AMB evidence drifted');
    code=code.replace(old,ambEvidence);
  }
  code=install(code,evidence,evidence+'\n'+ambEvidence.trimEnd());
  const exception='    function mkException(type, s, b, dt) {';
  const review=between(engine,'    function ambPmReviewCheck(s,b){',exception);
  if(code.includes('    function ambPmReviewCheck(s,b){')){
    const old=between(code,'    function ambPmReviewCheck(s,b){',exception);
    assert(old===review||new Set(['9a2af823630c30b1ca908ee201dc5c95ed1176713e6611f3f27ae4358ec4d16e','b56ee4d75a7d0f8d7e363a41fa2796ed9ea7e0b79dbc74fb86e42857f0e49ae3','11dcca25e39393d5b6b345f1ec3856f8a7c838c27b0699b2c33fd0337107f18b']).has(createHash('sha256').update(old).digest('hex')),'AMB review reasons drifted');
    code=code.replace(old,review);
  }else code=install(code,exception,review+exception);
  code=install(code,'? catpayReviewCheck(s, b) : null;','? ambPmReviewCheck(s,b) || catpayReviewCheck(s, b) : null;');
  code=install(code,'bo: { account: m.b.custAccount','bo: { ...(auditCompanyOf(m.b)===\'3NF\'?{bank:m.b.boIdentityRaw||m.b.bank||\'\'}:{}), account: m.b.custAccount');
  code=install(code,'bo: b ? { user: b.memberCode','bo: b ? { ...(auditCompanyOf(b)===\'3NF\'?{bank:b.boIdentityRaw||b.bank||\'\'}:{}), user: b.memberCode');
  const version=source('scripts/build-n8n-worker.mjs').match(/const WORKER_VERSION = "([^"]+)"/)[1];
  return code.replace(/1\.9\.\d+(?:-[a-z0-9-]+)?/g,version);
}
export function patchAmbWorkflow(workflow) {
  const next=structuredClone(workflow);
  const targets=new Set(['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception']);
  for(let i=0;i<next.nodes.length;i++){
    const node=next.nodes[i];
    if(targets.has(node.name))node.parameters.jsCode=patchAmbRuntime(node.parameters.jsCode);
    if(node.name==='ตรวจรายการ PDF ก่อน OCR' && typeof node.parameters?.jsCode==='string')
      node.parameters.jsCode=node.parameters.jsCode.replaceAll('(3XBET|3XB|3X|AT4|','(3NF|3XBET|3XB|3X|AT4|')
        .replaceAll('(3XB|3X|AT4|','(3NF|3XB|3X|AT4|');
  }
  const calculate=next.nodes.find(n=>n.name==='กระทบยอดและสร้าง Exception');
  if(!calculate)throw Error('Missing calculation node');
  let code=calculate.parameters.jsCode;
  const gate="const ambMissingBo=Formats.ambMissingBoDirections(files,job);\nif(ambMissingBo.length)return [{json:{job,result:null,exceptions:[],files:parseResults,quality_errors:[{parse_error:'3NF ต้องมี BO แยกฝาก-ถอนครบตามขอบเขต: ขาด '+ambMissingBo.join(', ')}]},pairedItem:{item:0}}];\n";
  if(!code.includes('const ambMissingBo=')){
    if(!code.includes('const stm=[],bo=[];'))throw Error('AMB BO coverage anchor changed');
    code=code.replace('const stm=[],bo=[];',gate+'const stm=[],bo=[];');
  }
  const anchor='// เมลอาจแนบไฟล์ STM/PM ชุดเดิมซ้ำต่างเวลา';
  const marker='const resolvedAmbBo=Formats.resolveAmbAccounts(stm,bo);';
  if(!code.includes(marker)){
    if(!code.includes(anchor))throw Error('AMB account resolution anchor changed');
    code=code.replace(anchor,marker+'\nbo.length=0;bo.push(...resolvedAmbBo);\n'+anchor);
  }
  code=code.replace("const systemOf=c=>['3XB'", "const systemOf=c=>c==='3NF'?'AMB':['3XB'");
  calculate.parameters.jsCode=code;
  return next;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const file of process.argv.slice(2)){
  const text=fs.readFileSync(file,'utf8'),before=JSON.parse(text);
  fs.writeFileSync(file,JSON.stringify(patchAmbWorkflow(before),null,text.includes('\n  ')?2:0)+'\n');
}
