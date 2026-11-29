const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('account-review-holds.js','utf8');
async function setup(reply){
 const calls=[],status={textContent:''},list={innerHTML:'',querySelectorAll:()=>[]},submit={disabled:false};
 const field=value=>({value,disabled:false,innerHTML:''});
 const elements={company:field('TEST'),account_pick:field('0000001000'),bank:field('BAY'),account:field('0000001000'),account_name:field('บัญชีจำลอง'),start_date:field('2026-11-28'),reason:field('เหตุผลพักบัญชีจำลองสำหรับทดสอบ')};
 const form={elements,querySelector:()=>submit,reset(){this.resetCalled=true;}};
 const controls={'[data-hold-state]':status,'[data-hold-list]':list,'[data-hold-form]':form,'[data-hold-account-detail]':{textContent:''},'[data-hold-refresh]':{}};
 const host={isConnected:true,innerHTML:'',querySelector:s=>controls[s],querySelectorAll:()=>[]};
 const context={FormData:class{constructor(f){this.form=f;}get(k){return this.form.elements[k]?.value;}},console};
 vm.createContext(context);vm.runInContext(source,context);
 await context.AccountReviewHolds.mountManager(host,{actor:()=> 'synthetic-reviewer',role:()=> 'admin',today:'2026-11-29',defaultStartDate:'2026-11-28',companies:async()=>['TEST'],accounts:async()=>[{company:'TEST',bank:'BAY',account:'0000001000',account_name:'บัญชีจำลอง',status:'active'}],scopes:async()=>[],save:async payload=>{calls.push(JSON.parse(JSON.stringify(payload)));if(reply instanceof Error)throw reply;return reply||{ok:true,hold:{company:payload.p_company,account:payload.p_account,business_date:payload.p_start_date}};}});
 return {calls,status,host,form,submit,controls,api:context.AccountReviewHolds,submitForm:()=>form.onsubmit({preventDefault(){}})};
}
test('pause form sends the explicitly selected effective date, not the calendar day',async()=>{
 const s=await setup();assert.match(s.host.innerHTML,/name="start_date" type="date" required value="2026-11-28"/);
 s.form.elements.start_date.value='2026-11-27';await s.submitForm();
 assert.equal(s.calls.length,1);assert.equal(s.calls[0].p_start_date,'2026-11-27');assert.equal(s.calls[0].p_action,'pause');
 assert.match(s.status.textContent,/มีผลตั้งแต่ 2026-11-27/);assert.equal(s.form.resetCalled,true);assert.equal(s.submit.disabled,false);
});
test('empty and invalid calendar dates never call the save adapter',async()=>{
 for(const date of ['', '2026-02-30','2026-2-28','0000-01-01','not-a-date']){
  const s=await setup();s.form.elements.start_date.value=date;await s.submitForm();assert.equal(s.calls.length,0,date);assert.match(s.status.textContent,/วันที่เริ่มพักมีผลให้ถูกต้อง/);
 }
 const leap=await setup();leap.form.elements.start_date.value='2024-02-29';await leap.submitForm();assert.equal(leap.calls[0].p_start_date,'2024-02-29');
});
test('existing hold receipt displays its actual date without claiming a date change',async()=>{
 const s=await setup({ok:true,unchanged:true,hold:{company:'TEST',account:'0000001000',business_date:'2026-11-26'}});await s.submitForm();
 assert.match(s.status.textContent,/พักอยู่แล้วตั้งแต่ 2026-11-26/);assert.match(s.status.textContent,/ยังไม่ได้เปลี่ยนวันเริ่มพัก/);assert.equal(s.form.resetCalled,undefined);assert.equal(s.calls.length,1);
});
test('mismatched scope/date, missing receipt and failed saves never claim success',async()=>{
 for(const reply of [{ok:true,hold:{company:'OTHER',account:'0000001000',business_date:'2026-11-28'}},{ok:true,hold:{company:'TEST',account:'9999999999',business_date:'2026-11-28'}},{ok:true,hold:{company:'TEST',account:'0000001000',business_date:'2026-11-29'}},{},new Error('synthetic service failure')]){
  const s=await setup(reply);await s.submitForm();assert.match(s.status.textContent,/เปิดพักบัญชีไม่สำเร็จ/);assert.equal(s.form.resetCalled,undefined);assert.equal(s.submit.disabled,false);assert.equal(s.calls.length,1);
 }
});
test('75 existing cases receive an effective-date overlay without mutating any row',async()=>{
 const s=await setup(),hold={company:'TEST',account:'0000001000',business_date:'2026-11-28',continuous:true,time_from:'00:00:00',time_to:'23:59:59'};
 const rows=Array.from({length:75},(_,i)=>({id:'synthetic-'+i,company:'TEST',account:'0000001000',date:'2026-11-28',status:'open',amount:i+1}));
 const before=JSON.stringify(rows);s.api.set([hold]);assert.equal(rows.filter(r=>s.api.match(r)).length,75);assert.equal(JSON.stringify(rows),before);
 assert.equal(s.api.match({...rows[0],date:'2026-11-27'}),null);assert.equal(s.api.match({...rows[0],company:'OTHER'}),null);assert.equal(s.api.match({...rows[0],account:'0000001001'}),null);
 const closed={...rows[0],status:'closed'};s.api.match(closed);assert.equal(closed.status,'closed');
 assert.equal(s.calls.length,0);
});
