import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx=vm.createContext({console});
vm.runInContext(fs.readFileSync(new URL('../formats.js',import.meta.url),'utf8')+'\nthis.F=Formats;',ctx);
const h=['id','amount','provider','status','requestTime','transactionId','updateTime','transferredAmount'];
const row=(status='PARTIAL',paid=300,tx='="test-bo-ref"',update='2026-12-01 00:44:55',request='2026-11-30 20:43:57')=>['provider-order',321,'celox',status,request,tx,update,paid];
const parse=(rows,name='3XB_PM_CELOX_W_2026-11-30.csv',date='2026-11-30')=>ctx.F.parse(name,[h,...rows],date);
for(const status of ['PARTIAL','SUCCESSED','SUCCESS-PARTIAL']){
 const p=parse([row(status)]);
 assert.equal(p.records.length,1);
 const r=p.records[0];
 assert.equal(r.amount,300); assert.equal(r.amountColumn,'transferredAmount');
 assert.equal(r.ref,'test-bo-ref'); assert.equal(r.timeColumn,'updateTime');
 assert.equal(r.date,'2026-12-01'); assert.equal(r.sec,44*60+55);
 assert.equal(r.requestDate,'2026-11-30'); assert.equal(r.crossDay,true);
 assert.equal(r.unpaidAmount,status==='SUCCESSED'?null:21);
}
assert.equal(parse([row('FAILED',0),row()]).records.length,1);
assert.equal(parse([row(),row()]).records.length,2,'physical repeated rows are retained');
for(const paid of ['',0,-1,'bad',300.123]) for(const status of ['PARTIAL','SUCCESSED']) {
 assert.throws(()=>parse([row(status,paid)]),/transferredAmount/);
}
for(const [tx,time] of [['','2026-11-30 20:44:00'],['ref','']]) {
 assert.throws(()=>parse([row('SUCCESSED',300,tx,time)]),/transactionId.*updateTime/);
}
assert.equal(parse([row('PARTIAL',400)]).records.length,0,'paid cannot exceed requested');
assert.equal(parse([row('PARTIAL')],'MR9_PM_CELOX_W_2026-11-30.csv').records.length,0);
assert.equal(parse([row('PARTIAL')],'3XB_PM_CELOX_D_2026-11-30.csv').records.length,0);
assert.equal(parse([row('SUCCESSED',300,'ref','2026-12-02 00:44:00')]).records.length,0,'unrelated day stays outside scope');
const other=[...row('PARTIAL')]; other[2]='corepay';
assert.equal(parse([other],'3XB_PM_COREPAY_W_2026-11-30.csv').records.length,0,'other provider partial rules unchanged');
console.log('CELOX actual payouts, partial/success states, source identity, next-day settlement and fail-closed fields passed');
