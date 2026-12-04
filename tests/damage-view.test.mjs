import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const start=app.indexOf('function renderLiveDamage(root) {');
const end=app.indexOf('\nVIEWS.damage =',start);
const listeners={};
const context=vm.createContext({
  state:{filters:{from:'2026-09-01',to:'2026-09-12',company:'ALL'}},
  liveDamageState:{key:'test',ready:true,rows:[{id:'TEST-ONLY-1',date:'2026-09-11',company:'MC8',employee:'ข้อมูลทดสอบ',amount:34.15,cause:'[damage:v1:system] ตัวอย่างทดสอบ ไม่ใช่ข้อมูลจริง',evidence:true,financeStatus:'รอปิดรอบ',exceptionId:'-'}],evidence:[],evidenceReady:true,updatedAt:null,category:'ALL'},
  damageQueryKey:()=> 'test', inRange:()=>true, canAccessCompany:()=>true,
  normalizeLiveCompanyCode:x=>x,companyMaster:()=>[{code:'MC8'}],rangeLabel:()=> 'ข้อมูลทดสอบเท่านั้น',
  h:x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  num:x=>String(x),money:x=>Number(x).toFixed(2),money0:x=>String(x),
  $:s=>({value:'2026-10',addEventListener:(event,fn)=>listeners[s+':'+event]=fn}), Charts:{draw:()=>{}},bindStoredFileLinks:()=>{},
  render:()=>{context.rendered=true;},
  go:()=>{},exportSheets:(name,sheets)=>{context.exported=sheets;},toast:()=>{},
  can:()=>false,
});
const labelStart=app.indexOf('function damageDisplayCode(d)');
const labelEnd=app.indexOf('\nfunction openWrongClosureReversal',labelStart);
vm.runInContext(fs.readFileSync(new URL('../damage-summary.js',import.meta.url),'utf8')+'\n'+app.slice(labelStart,labelEnd)+'\n'+app.slice(start,end),context);
const root={innerHTML:'',querySelectorAll(selector){
  if(selector!=='[data-damage-drill]') return [];
  return [...this.innerHTML.matchAll(/data-damage-drill="([^"]+)" data-damage-value="([^"]+)"/g)].map(m=>{const value=m[2].replace(/&quot;/g,'"').replace(/&amp;/g,'&');return {dataset:{damageDrill:m[1],damageValue:value},addEventListener(event,fn){listeners['drill:'+m[1]+':'+value]=fn;}};});
}};
context.root=root;
vm.runInContext('renderLiveDamage(root)',context);
assert.match(root.innerHTML,/สรุปตามประเภทความเสียหาย/);
assert.match(root.innerHTML,/Export Excel/);
assert.match(root.innerHTML,/34\.15/);
listeners['#damageExportLive:click']();
assert.equal(context.exported.length,6);
assert.equal(context.exported[1].rows[0][4],'ยืนยันความเสียหาย');
assert.equal(context.exported[1].rows[0][7],34.15);
assert.equal(context.exported[1].rows[0][11],'ไม่ระบุเวลา');
assert.equal(context.exported[1].rows[0][13],'รอยืนยันกะ');
assert.equal(context.exported[1].rows[0][14],'รอยืนยันรหัสทีม');
assert.match(root.innerHTML,/สรุปความเสียหายรายเดือน/);
assert.match(root.innerHTML,/ยอดรวมแยกรหัสทีม/);
assert.match(root.innerHTML,/ยอดรวมแยกพนักงาน/);
listeners['#damageCategoryFilter:change']({target:{value:'employee'}});
assert.doesNotMatch(root.innerHTML,/TEST-ONLY-1/);
context.liveDamageState.category='ALL';
context.liveDamageState.rows=[
  {id:'A1',date:'2026-10-01',company:'MC8',shift:'night',employee:'A',employeeCode:'TNX1',time:'23:59:00',amount:500,cause:'[damage:v2:employee] test',exceptionId:'-'},
  {id:'B1',date:'2026-10-02',company:'MC8',shift:'day',employee:'TNX1',amount:1000,cause:'[damage:v2:pm] test',exceptionId:'-'},
  {id:'C1',date:'2026-10-02',company:'MC8',shift:'night',employee:'TNX5',amount:100,cause:'[damage:v2:game] test',exceptionId:'-'},
];
vm.runInContext('renderLiveDamage(root)',context);
listeners['drill:team:X1']();
assert.equal(context.liveDamageState.team,'X1');
assert.doesNotMatch(root.innerHTML,/>C1</);
listeners['drill:employee:'+JSON.stringify(['MC8','TNX1','A','กะดึก 20:00–08:00'])]();
listeners['#damageExportLive:click']();
assert.equal(context.exported[1].rows.length,1);
assert.equal(context.exported[1].rows[0][7],500);
assert.equal(context.exported[1].rows[0][11],'23:59:00');
listeners['#damageDrillReset:click']();
assert.equal(context.liveDamageState.team,'ALL');
assert.equal(context.liveDamageState.employee,'ALL');
listeners['#damageMonthApply:click']();
assert.equal(context.state.filters.from,'2026-10-01');
assert.equal(context.state.filters.to,'2026-10-31');
assert.equal(context.rendered,true);
vm.runInContext('renderLiveDamage(root)',context);
// Dedicated PNG action exports the same filtered snapshot and rejects mid-export changes.
vm.runInContext(fs.readFileSync(new URL('../damage-summary-image.js',import.meta.url),'utf8'),context);
context.state.route='damage';context.displayTime=()=> '2026-12-04 10:00 (เวลาไทย)';
context.Sb={signedIn:()=>true,authUser:()=>({id:'QA-user'})};
context.Exporter={saveBlob:(blob,name)=>{context.pngSaved={blob,name};}};
context.ReportPng={fromSvg:async svg=>{context.pngSvg=svg;return 'QA-png';}};
vm.runInContext('renderLiveDamage(root)',context);
await listeners['#damageExportPng:click']({currentTarget:{disabled:false}});
assert.match(context.pngSaved.name,/2026-10-01-2026-10-31\.png$/);
assert.match(context.pngSvg,/23:59 น/);
context.pngSaved=null;context.ReportPng.fromSvg=async()=>{context.liveDamageState.category='employee';return 'QA-png';};
await listeners['#damageExportPng:click']({currentTarget:{disabled:false}});
assert.equal(context.pngSaved,null,'Changed filters must cancel PNG before save');
context.liveDamageState.category='ALL';
if(process.env.DAMAGE_PREVIEW) {
  context.liveDamageState.rows=[
    {id:'TEST-X1',date:'2026-10-01',company:'MC8',shift:'day',employee:'TNX1',employeeCode:'TNX1',amount:5000,cause:'[damage:v2:employee] ตัวอย่างทดสอบเท่านั้น',exceptionId:'-',collectionReady:true,collection:{category:'employee',party_name:'TNX1',party_code:'TNX1',shift:'day',approved_amount:5000,paid_amount:2000}},
    {id:'TEST-X8',date:'2026-10-02',company:'MC8',shift:'night',employee:'TNX8',employeeCode:'TNX8',amount:1000,cause:'[damage:v2:employee] ตัวอย่างทดสอบเท่านั้น',exceptionId:'-',collectionReady:true,collection:{category:'employee',party_name:'TNX8',party_code:'TNX8',shift:'night',approved_amount:1000,paid_amount:0}},
    {id:'TEST-X5',date:'2026-10-03',company:'MC8',shift:'night',employee:'TNX5',employeeCode:'TNX5',amount:2000,cause:'[damage:v2:employee] ตัวอย่างทดสอบเท่านั้น',exceptionId:'-',collectionReady:true,collection:{category:'employee',party_name:'TNX5',party_code:'TNX5',shift:'night',approved_amount:2000,paid_amount:0}},
  ];
  vm.runInContext('renderLiveDamage(root)',context);
  fs.writeFileSync(process.env.DAMAGE_PREVIEW,`<!doctype html><html lang="th"><meta charset="utf-8"><title>ทดสอบหน้าความเสียหาย ไม่ใช่ข้อมูลจริง</title><link rel="stylesheet" href="http://127.0.0.1:8765/styles.css"><body><main style="padding:28px"><p>ทดสอบหน้าจอด้วยข้อมูลสมมติ ไม่ใช่ทะเบียนจริง</p>${root.innerHTML}</main></body></html>`);
}
console.log('Damage view: rendered category summary, filter and Excel export verified with synthetic records');
