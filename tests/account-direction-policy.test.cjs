const assert=require('node:assert/strict');
const api=require('../mc8-live-sheets.js');
const schema=require('../mc8-sheet-schema.js');
function row(company,account,label,direction,index){return {company,account,boAccountLabel:label,direction,key:index,isPair:true,kind:'matched',boAmount:index+1,pmAmount:index+1,boDate:'2026-10-09',pmDate:'2026-10-09',bo:{reference:`bo-${index}`},pm:{reference:`pm-${index}`}};}
for(const company of api.COMPANIES){
  for(const [account,label,split] of [['AUTOPEER','ATP PAYMENT 00000ATP',true],['5034633029','SCB ภานุพงษ์ 5034633029',['3NF','AT4','FR8','SK8'].includes(company)],['0812792075','TMN รุ่งฟ้า 0812792075',['3NF','AT4','FR8','SK8','UFABET7M'].includes(company)]]){
    const rows=['deposit','withdraw'].map((d,i)=>row(company,account,label,d,i)),before=JSON.stringify(rows);
    const groups=api.accountReviewGroups(rows);
    assert.equal(groups.length,split?2:1,`${company} ${label}`);
    assert.equal(new Set(groups.flatMap(g=>g.rows)).size,2);
    if(split)for(const g of groups){assert.equal(new Set(g.rows.map(r=>r.direction)).size,1);assert.match(g.label,/ฝาก|ถอน/);}
    for(const g of groups)assert.deepEqual(api.filter(rows,'all','all','all',g.key),g.rows);
    const sheets=api.buildAuditExportSheets(rows,company,'2026-10-09',true,schema);
    assert.equal(sheets.length,2+groups.length);
    assert.equal(new Set(sheets.map(s=>s.name.toLowerCase())).size,sheets.length);
    assert.equal(sheets[1].footerRows[0][4],3);assert.equal(sheets[1].footerRows[0][5],3);
    assert.equal(JSON.stringify(rows),before);
  }
}
for(const [company,account] of [['FR8','999999999999 : Manual'],['AT4','0000000009 : Manual'],['SK8','1111111111 : Manual'],['UFABET7M','บัญชีPM บ้านอื่น(ยืม)'],['3XB','ยืม PM บริษัทอื่น']]){
  assert.equal(api.accountReviewGroups(['deposit','withdraw'].map((d,i)=>row(company,account,account,d,i))).length,company==='3XB'?1:2);
}
for(const company of api.COMPANIES){
  const rows=['deposit','withdraw'].map((d,i)=>row(company,'5034633029',`${d==='deposit'?'ฝาก':'ถอน'} SCB ภานุพงษ์ 5034633029`,d,i));
  assert.equal(api.accountReviewGroups(rows).length,['3NF','AT4','FR8','SK8'].includes(company)?2:1,'bank identity combines directional BO aliases only where allowed');
}
const directional=['deposit','withdraw'].map((d,i)=>row('UFABET7M','COREPAY','CP PAYMENT ถอน 0000000001',d,i));
assert.equal(api.accountReviewGroups(directional).length,2,'source label must never override actual transaction direction');
const longLabel='บัญชีPM บ้านอื่น(ยืม) '.repeat(3);
const longSheets=api.buildAuditExportSheets(['deposit','withdraw'].map((d,i)=>row('UFABET7M',longLabel,longLabel,d,i)),'UFABET7M','2026-10-09',true,schema).slice(2);
assert.ok(longSheets.some(s=>s.name.endsWith('ฝาก'))&&longSheets.some(s=>s.name.endsWith('ถอน')),'Excel 31-character limit preserves the direction suffix');
console.log('All nine companies: PM direction split, bank policy, unchanged totals and unique web/export groups passed');
for(const account of ['0812792075','0639274201']){
  const named=`ฝาก TMN ชื่อจาก BO ${account}`;
  const rows=['deposit','withdraw'].flatMap((direction,i)=>{
    const bo=row('UFABET7M',account,named,direction,10+i);
    const numeric=row('UFABET7M',account,account,direction,20+i);
    const stm={...row('UFABET7M',account,'',direction,30+i),isPair:false,boAmount:null,boDate:'',bo:{},kind:'review'};
    return [bo,numeric,stm];
  });
  const before=JSON.stringify(rows),totals=api.summarize(rows),groups=api.accountReviewGroups(rows);
  assert.equal(groups.length,2,'TMN numeric/BO/STM-only aliases share one group per direction');
  for(const group of groups){
    assert.equal(group.rows.length,3);
    assert.match(group.label,/TMN ชื่อจาก BO/);
    assert.equal((group.label.match(/ฝาก|ถอน/g)||[]).length,1,'label contains only the actual direction');
    assert.ok(group.rows.every(r=>r.direction===group.direction));
  }
  assert.deepEqual(api.summarize(groups.flatMap(g=>g.rows)),totals);
  assert.equal(JSON.stringify(rows),before,'no amounts, matches or cases mutated');
  const sheets=api.buildAuditExportSheets(rows,'UFABET7M','2026-10-09',true,schema).slice(2);
  assert.equal(sheets.length,2);assert.ok(sheets.some(s=>s.name.includes('ฝาก'))&&sheets.some(s=>s.name.includes('ถอน')));
  const orphan={...rows[2],boAccountLabel:''};
  const orphanGroup=api.accountReviewGroups([orphan])[0];
  assert.match(orphanGroup.label,/TMN/);assert.ok(!orphanGroup.label.includes('ไม่มี BO'),'STM-only TMN uses named account without hiding its waiting record');
}
console.log('7M TMN direction labels and numeric/STM-only aliases passed with unchanged financial rows');
{
  const transfer=[4000,4000,1999].map((amount,i)=>({...row('UFABET7M','0639274201','ฝาก TMN สรวิศา 0639274201','deposit',100+i),boAmount:amount,pmAmount:amount,reason:'seven-m-internal-transfer-reciprocal',boSource:{fileId:'bo',row:2077+i*2},pmSource:{fileId:'stm',row:i+1}}));
  transfer.forEach(r=>{r.bo.reference='โยกเงิน';});
  assert.equal(api.summarize(transfer).boCount,3,'same description/amount must not collapse distinct verified BO rows');
  assert.equal(api.summarize([...transfer,transfer[0]]).boCount,3,'repeated evidence of the identical source row is still deduplicated');
  const ordinary=row('UFABET7M','0639274201','ฝาก TMN สรวิศา 0639274201','deposit',200);
  const rows=[...transfer,ordinary],before=JSON.stringify(rows),saved=api.summarize(rows);
  const groups=api.accountReviewGroups(rows),withdraw=groups.find(g=>g.direction==='withdraw');
  assert.equal(groups.length,2);
  assert.equal(withdraw.rows.length,3,'keep both equal-amount source rows');
  assert.equal(api.summarize(withdraw.rows).boCents,999900);
  assert.equal(withdraw.label,'ถอน TMN สรวิศา 0639274201');
  assert.deepEqual(api.filter(rows,'all','all','all',withdraw.key),withdraw.rows);
  assert.deepEqual(api.filter(rows,'all','withdraw','all',withdraw.key),withdraw.rows,'withdrawal filter includes verified transfer withdrawals');
  const exportSheets=api.buildAuditExportSheets(rows,'UFABET7M','2026-10-09',true,schema);
  const output=exportSheets.find(s=>s.name.includes('ถอน'));
  assert.equal(output.rows.length,3);
  assert.ok(output.rows.every(r=>r[output.headers.indexOf('ประเภท')]==='ถอน'));
  assert.equal(output.footerRows[0][output.headers.indexOf('BO ถอน')],9999);
  assert.equal(output.footerRows[0][output.headers.indexOf('BO ฝาก')],0);
  assert.deepEqual(api.summarize(rows),saved);
  assert.equal(JSON.stringify(rows),before,'presentation must not mutate saved directions/matches/cases');
  for(const company of ['FR8','3XB'])assert.ok(api.accountReviewGroups(transfer.map(r=>({...r,company}))).every(g=>g.direction!=='withdraw'),'only 7M verified TMN transfers');
  assert.ok(api.accountReviewGroups(transfer.map(r=>({...r,reason:'legacy-rule'}))).every(g=>g.direction==='deposit'),'never infer by amount or transfer text');
}
console.log('7M verified TMN transfer withdrawals: 3 rows / 9999 with unchanged saved reconciliation');
