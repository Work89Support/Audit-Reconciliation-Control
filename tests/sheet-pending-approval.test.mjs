import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {Window}=await import(process.argv[2]||'happy-dom');
const {fixture,id}=require('./fixtures/late-bbl-display.cjs');
const source=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');

for(const manual of [false,true]){
 const data=fixture('SK8'),day=data.run.business_date,account=data.cases[0].account;
 const pending=['23:11:00','23:22:00'].map((time,i)=>({...structuredClone(data.cases[0]),
  id:id(800+i),code:'SYNTHETIC-PENDING-'+i,direction:'ถอน',status:'pair_pending',
  system_amount:1000,bo_time:time,closure_rule:null,late_bbl_source_file_id:null,
  cross_day_image_request_id:id(900+i),customer_details:{bo:{bank:account,user:'SYNTHETIC-PENDING'},
   source_rows:{bo:{fileId:id(3),row:100+i}}}}));
 data.cases.push(...pending);
 if(manual){data.primaryResult={id:id(950),case_set:{items:[]}};data.lateBbl.primary_id=id(950);}
 const original=JSON.stringify(data),window=new Window({url:'https://example.test/'});
 window.structuredClone=structuredClone;
 window.ManualPrimary={noticeInfo:()=>''};
 for(const file of ['mc8-sheet-schema.js','late-bbl-display.js','mc8-live-sheets.js'])window.eval(source(file));
 const S=window.MC8LiveSheets,host=window.document.createElement('main');window.document.body.append(host);
 let actions=0,loads=0;
 S.mount(host,{company:'SK8',companies:['SK8'],date:day,signedIn:()=>true,
  load:async()=>{loads++;return data;},onCase:()=>{actions++;},
  onRecheck:()=>{actions++;},registerBoSourceCases:()=>{actions++;}});
 await new Promise(resolve=>setImmediate(resolve));
 const rows=S.rowsOf(data,'SK8'),group=S.accountReviewGroups(rows).find(g=>g.rows.some(r=>r.case?.id===pending[0].id));
 const tab=[...host.querySelectorAll('[data-live-sheet]')].find(b=>b.dataset.liveSheet===group.key);
 assert.ok(tab,'the pending rows remain on their existing account tab');tab.click();
 for(const item of pending){
  const rendered=[...host.querySelectorAll('.mc8-grid tbody tr')].find(tr=>tr.textContent.includes(item.bo_time));
  assert.ok(rendered,'each submitted BO row remains visible');
  const badge=rendered.querySelector('button.mc8-pending-approval');
  assert.equal(badge?.textContent,'รอหัวหน้าอนุมัติ');assert.equal(badge.disabled,true);
  assert.equal(badge.getAttribute('aria-disabled'),'true');assert.equal(badge.onclick,null);
  assert.equal(rendered.querySelector('[data-live-case]'),null,'pending rows cannot resubmit or close');
  assert.ok(rendered.classList.contains('mc8-neutral'),'pending approval is not a missing-source error');
  badge.click();badge.dispatchEvent(new window.MouseEvent('click',{bubbles:true}));
 }
 assert.equal(actions,0,'disabled approval indicators never invoke case/recheck/write actions');
 const pendingRows=rows.filter(r=>pending.some(e=>e.id===r.case?.id));
 assert.equal(pendingRows.length,2);assert.ok(pendingRows.every(r=>r.lateBblPending&&!r.isPair));
 assert.ok(pendingRows.every(r=>S.auditStatus(r,true)==='รอหัวหน้าอนุมัติ'&&!S.canOpenRealCase(r,true)));
 const workbook=S.buildAuditExportSheets(rows,'SK8',day,true,window.MC8SheetSchema,data.run.summary.bo_first);
 const detail=workbook.find(s=>s.name===account+' ถอน');
 assert.equal(detail.rows.filter(r=>r[detail.headers.indexOf('สถานะ Audit')]==='รอหัวหน้าอนุมัติ').length,2,
  'Excel and the live sheet report the same saved status');
 assert.equal(rows.filter(r=>r.lateBblResolved).length,14,'already closed BBL evidence stays unchanged');
 assert.ok(rows.filter(r=>r.case?.status==='closed').every(r=>!S.canOpenRealCase(r,true)));
 // Supplemental flags cannot conceal a persisted approval request.
 for(const flags of [{waiting:true},{lateBblPending:true},{lateBblUnpaired:true}]){
  assert.equal(S.auditStatus({...pendingRows[0],...flags},true),'รอหัวหน้าอนุมัติ');
 }
 await host.auditRefreshInPlace();
 assert.equal(host.querySelectorAll('button.mc8-pending-approval').length,2,'refresh keeps both indicators');
 assert.equal(loads,2);assert.equal(actions,0);assert.equal(JSON.stringify(data),original,
  'report, source evidence, pending requests and closed cases are immutable');
 await window.happyDOM.close();
}
console.log('PASS sheet pending approval: two disabled neutral controls, auto/manual results, late BBL precedence, Excel parity, refresh, zero case actions and unchanged closed cases.');
