const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('account-review-holds.js','utf8');
async function setup({reply,refreshFails=false,start='2026-11-28'}={}){
 const calls=[],status={textContent:''},date={value:'2026-11-29'},reason={value:'ตรวจหลักฐานครบและบัญชีกลับมาใช้ได้แล้ว'},button={dataset:{release:'synthetic-hold',company:'TEST',account:'0000001000',revision:'2',startDate:start},disabled:false,isConnected:true};
 const hold={id:'synthetic-hold',company:'TEST',account:'0000001000',bank:'BAY',account_name:'บัญชีจำลอง',business_date:start,time_from:'00:00:00',time_to:'23:59:59',revision:2,continuous:true,active:true};
 const list={innerHTML:'',querySelector:s=>s.includes('data-release-reason')?reason:date,querySelectorAll:s=>s==='[data-release]'?[button]:[]};
 const field=value=>({value,disabled:false,innerHTML:''}),form={elements:{company:field('TEST'),account_pick:field(hold.account),bank:field('BAY'),account:field(hold.account),account_name:field(hold.account_name)},querySelector:()=>({disabled:false})};
 const controls={'[data-hold-state]':status,'[data-hold-list]':list,'[data-hold-form]':form,'[data-hold-account-detail]':{textContent:''},'[data-hold-refresh]':{}};
 const host={isConnected:true,innerHTML:'',querySelector:s=>controls[s],querySelectorAll:()=>[]};
 const ctx={console};vm.createContext(ctx);vm.runInContext(source,ctx);let reads=0;
 await ctx.AccountReviewHolds.mountManager(host,{actor:()=> 'synthetic-reviewer',role:()=> 'admin',today:'2026-11-30',defaultStartDate:'2026-11-28',companies:async()=>['TEST'],accounts:async()=>[{...hold,status:'active'}],scopes:async()=>{if(++reads>1&&refreshFails)throw Error('synthetic refresh failure');return [hold];},save:async payload=>{calls.push(JSON.parse(JSON.stringify(payload)));if(reply instanceof Error)throw reply;return reply||{ok:true,hold:{id:hold.id,company:hold.company,account:hold.account},control:{hold_id:hold.id,effective_end_date:payload.p_start_date,revision:3}};}});
 return {calls,status,date,reason,button,hold,list,api:ctx.AccountReviewHolds};
}
test('release date is visible and sends the selected day with the existing revision',async()=>{
 const s=await setup();assert.match(s.list.innerHTML,/วันที่ปลดพักมีผล/);assert.match(s.list.innerHTML,/min="2026-11-28" value="2026-11-28"/);
 s.date.value='2026-11-29';await s.button.onclick();assert.equal(s.calls.length,1);
 assert.deepEqual(s.calls[0],{p_action:'resume',p_company:'TEST',p_account:'0000001000',p_bank:null,p_account_name:null,p_reason:s.reason.value,p_start_date:'2026-11-29',p_expected_revision:2});
 assert.match(s.status.textContent,/มีผลตั้งแต่ 2026-11-29/);assert.doesNotMatch(s.status.textContent,/ตั้งแต่วันนี้/);
 const future=await setup({start:'2026-12-01'});assert.match(future.list.innerHTML,/min="2026-12-01" value="2026-12-01"/);
});
test('invalid, empty and before-start dates do not call any save API',async()=>{
 for(const value of ['','2026-02-30','0000-01-01','2026-11-27']){const s=await setup();s.date.value=value;await s.button.onclick();assert.equal(s.calls.length,0,value);assert.match(s.status.textContent,/วันที่ปลดพักมีผลให้ถูกต้อง/);}
 const short=await setup();short.reason.value='สั้น';await short.button.onclick();assert.equal(short.calls.length,0);assert.match(short.status.textContent,/เหตุผล/);
});
test('release only claims success for the exact scope, effective date and next revision',async()=>{
 const good={ok:true,hold:{id:'synthetic-hold',company:'TEST',account:'0000001000'},control:{hold_id:'synthetic-hold',effective_end_date:'2026-11-29',revision:3}};
 for(const reply of [{},{...good,hold:{...good.hold,company:'OTHER'}},{...good,hold:{...good.hold,id:'other'}},{...good,hold:{...good.hold,account:'9999999999'}},{...good,control:{...good.control,hold_id:'other'}},{...good,control:{...good.control,effective_end_date:'2026-11-30'}},{...good,control:{...good.control,revision:2}},new Error('stale revision')]){
  const s=await setup({reply});await s.button.onclick();assert.equal(s.calls.length,1);assert.match(s.status.textContent,/ปลดพักไม่สำเร็จ/);assert.equal(s.button.disabled,false);
 }
});
test('a successful release followed by refresh failure remains a confirmed receipt',async()=>{
 const s=await setup({refreshFails:true});await s.button.onclick();assert.match(s.status.textContent,/บันทึกวันปลดพักแล้ว มีผลตั้งแต่ 2026-11-29 แต่โหลดทะเบียนไม่สำเร็จ/);assert.doesNotMatch(s.status.textContent,/^ปลดพักไม่สำเร็จ/);assert.equal(s.button.disabled,true);assert.equal(s.calls.length,1);
});
test('effective release boundary preserves old cases, amounts and closed statuses',async()=>{
 const s=await setup(),scope={...s.hold,effective_end_date:'2026-11-29',active:false};s.api.set([scope]);
 const rows=Array.from({length:75},(_,i)=>({id:'synthetic-'+i,company:'TEST',account:'0000001000',date:'2026-11-28',amount:i+1,status:i===0?'closed':'open'})),snapshot=JSON.stringify(rows);
 assert.equal(rows.filter(r=>s.api.match(r)).length,75);assert.equal(s.api.match({...rows[1],date:'2026-11-29'}),null);assert.equal(s.api.match({...rows[1],date:'2026-11-30'}),null);assert.equal(s.api.match({...rows[1],company:'OTHER'}),null);assert.equal(JSON.stringify(rows),snapshot);assert.equal(s.calls.length,0);
});
