import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const ctx=vm.createContext({console});
vm.runInContext(fs.readFileSync(new URL('../pdf-stm.js',import.meta.url),'utf8')+';this.P=PdfStm;',ctx);
const P=ctx.P;
const header='BANGKOK BANK\nAccount No. 1234567890\n';
const body='01/10/26 B/F 100.00\n01/10/26 TRANSFER 25.00 125.00 mPhone\n01/10/26 TRF TO OTH BK 5.00 120.00 mPhone\n01/10/26 TRANSFER 25.00 145.00 mPhone\n02/10/26 TRF TO OTH BK 10.00 135.00 mPhone';
const pages=text=>[text.split('\n').map(text=>({text,items:text.split(/\s+/).map(s=>({s}))}))];
for(const company of ['3XB','AT4','FR8','MC8','MR9','PS8','SK8','UFABET7M','UR9']) {
  const name=company+'_STM_BBL_TEST_DW_2026-10-01.pdf';
  for(const result of [await P.parseText(name,header+body,'2026-10-01'),await P.parse(name,pages(header+body),'2026-10-01')]) {
    assert.equal(result.quality.complete,true);
    assert.equal(result.quality.parsedRows,4,'B/F is not a transaction');
    assert.equal(result.records.length,3,'adjacent printed date stays out of the day');
    assert.deepEqual(Array.from(result.records,r=>[r.amount,r.direction,r.balance]),[[25,'deposit',125],[5,'withdraw',120],[25,'deposit',145]]);
    assert.equal(result.records[0].bblOpeningBalance.balance,100);
    assert.equal(result.records[0].bblOpeningBalance.date,'2026-10-01');
    assert.equal(result.records[0].bblOpeningBalance.sourceLine,3);
    assert.equal(result.records[0].page,1);
    assert.equal(result.records[0].sourceLine,4);
    assert.equal(result.records[0].noTime,true);
    assert.equal(result.dropped['วันที่ไม่ตรงกับวันที่ตรวจ'],1);
  }
}
for(const [opening,amount,balance,direction]of [[100,25,75,'withdraw'],[0,25,25,'deposit']]) {
  const r=await P.parseText('SK8_STM_BBL_TEST.pdf',header+`01/10/26 B/F ${opening.toFixed(2)}\n01/10/26 TRANSFER ${amount.toFixed(2)} ${balance.toFixed(2)} mPhone`,'2026-10-01');
  assert.equal(r.quality.complete,true);assert.equal(r.records[0].direction,direction);
}
for(const [label,text]of [
  ['missing B/F',body.replace('01/10/26 B/F 100.00\n','')],
  ['closing balance is not opening',body.replace('B/F','C/F')],
  ['wrong opening amount',body.replace('B/F 100.00','B/F 99.00')],
  ['future opening date',body.replace('01/10/26 B/F','03/10/26 B/F')],
  ['unreadable opening',body.replace('B/F 100.00','B/F unreadable')],
  ['contradictory printed direction',body.replace('01/10/26 TRANSFER 25.00 125.00','01/10/26 TRF TO OTH BK 25.00 125.00')],
  ['unread transaction between anchor and movement',body.replace('B/F 100.00','B/F 100.00\n01/10/26 TRANSFER unreadable')],
  ['ambiguous opening anchors',body.replace('B/F 100.00','B/F 100.00\n01/10/26 B/F 100.00')],
]) {
  const r=await P.parseText('SK8_STM_BBL_TEST.pdf',header+text,'2026-10-01');
  assert.equal(r.quality.complete,false,label);
}
const multipage=await P.parseText('SK8_STM_BBL_TEST.pdf',header+'01/10/26 B/F 100.00\n01/10/26 TRANSFER 25.00 125.00 mPhone\f'+header+'01/10/26 B/F 125.00\n01/10/26 TRANSFER 25.00 150.00 mPhone','2026-10-01');
assert.equal(multipage.quality.complete,true);assert.equal(multipage.records.length,2);assert.equal(multipage.records[1].page,2);
const gap=await P.parseText('SK8_STM_BBL_TEST.pdf',header+'01/10/26 B/F 100.00\n01/10/26 TRANSFER 25.00 125.00 mPhone\f'+header+'01/10/26 B/F 200.00\n01/10/26 TRANSFER 25.00 225.00 mPhone','2026-10-01');
assert.equal(gap.quality.complete,false,'new page opening cannot hide a balance gap');
const other=await P.parseText('AT4_STM_KTB_TEST.pdf',header.replace('BANGKOK BANK','บริษัท ธนาคารกรุงไทย จำกัด มหาชน')+body,'2026-10-01');
assert.ok(other.records.every(r=>!r.bblOpeningBalance),'BBL anchor does not affect another bank');
console.log('PASS BBL opening balance: nine companies, native/positioned text, first deposit/withdrawal, zero balance, source lineage, repeated rows, adjacent dates, page continuity and fail-closed invalid evidence. No production writes.');
