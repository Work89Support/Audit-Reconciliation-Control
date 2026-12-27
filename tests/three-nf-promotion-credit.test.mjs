import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchAmbWorkflow} from '../scripts/patch-3nf-amb.mjs';
const files=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean),copies=[['web',null]];
for(const path of files){const w=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchAmbWorkflow(w),w,'idempotent AMB patch');for(const n of w.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)))copies.push([path+':'+n.name,n.parameters.jsCode]);}
const h=['Bank','Username','Date','Slip Date','Wallet Type','Amount','Finance Type','Bank Account','Remark'];
const promotion=['( 0 ) TAKEPROMOTION','SYNTHETIC','2026-12-26T11:03:01+07:00','','CREDIT',30,'TAKEPROMOTION','SYNTHETIC-ACCOUNT','TAKEPROMOTION(SYNTHETIC)'];
const cash=['( 0 ) AUTOPEER','SYNTHETIC','2026-12-26T11:03:01+07:00','','CREDIT',100,'AUTOPEER','SYNTHETIC-ACCOUNT','TAKEPROMOTION in a note is not an exclusion'];
for(const[name,code]of copies){const mod=k=>{if(!code)return fs.readFileSync(k.toLowerCase()+'.js','utf8');const a=code.indexOf('const '+k+' ='),b=code.indexOf('\n})();',a);return code.slice(a,b+7);};const c=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(mod).join('\n')+'\nglobalThis.api={Formats,Engine}',c);const{Formats:F,Engine:E}=c.api;
 const parse=(rows,file='3NF_BO_D_2026-12-26.xlsx')=>F.parse(file,rows,'2026-12-26');
 const r=parse([h,promotion,cash]);assert.equal(r.records.length,1,name);assert.equal(r.records[0].account,'AUTOPEER');assert.equal(r.records[0].amount,100);assert.equal(r.aux.length,1);assert.equal(r.aux[0].kind,'xb_information');assert.equal(r.aux[0].infoCategory,'TAKEPROMOTION');assert.equal(r.aux[0].amount,30);assert.equal(r.aux[0].rowNo,2);assert.equal(r.aux[0].raw,promotion.join(' | '));assert(!r.channels.TAKEPROMOTION);
 const pm=F.parse('3NF_PM_AUTOPEER_D_2026-12-26.xlsx',[['Username','Amount','Updated Date','Status'],['SYNTHETIC',100,'2026-12-26T11:03:01+07:00','SUCCESS']],'2026-12-26');const out=await E.reconcile(pm.records,r.records,{rules:{crossDay:true},toleranceDeposit:90,toleranceWithdraw:180},[],null);assert.equal(out.matched,1);assert.equal(out.boCount,1);assert.equal(out.exceptions.length,0);
 for(const[col,value]of [[4,'CASH'],[6,'AUTOPEER'],[6,''],[5,0],[2,'']]){const bad=[...promotion];bad[col]=value;assert.throws(()=>parse([h,bad]),/ยืนยันว่าเป็นเครดิตโปรโมชั่นไม่ได้/,'ambiguous promotion remains blocked');}
 assert.throws(()=>parse([h,promotion],'3NF_BO_W_2026-12-26.xlsx'),/เครดิตโปรโมชั่นไม่ได้/,'no withdrawal exclusion');
 const similar=[...promotion];similar[0]='( 0 ) TAKEPROMOTIONPAY';similar[3]=similar[2];assert.equal(parse([h,similar]).records.length,1,'similar provider names cannot hide cash');
 const missing=[...cash];missing[0]='( 1 ) SCB';assert.throws(()=>parse([h,missing]),/Slip Date/,'bank deposits still require actual slip time');
 for(const label of ['BONUS','CASHBACK','ADDCREDIT']){const old=[...promotion];old[0]='( 0 ) '+label;old[6]=label;assert.equal(parse([h,old]).aux.length,1,'legacy internal credits retained');}
}
console.log('PASS TAKEPROMOTION: exact operation+credit wallet+deposit scope, raw evidence retained in aux, no cash totals/cases, neighboring deposit reconciles, ambiguous labels/wallets/amounts/times fail closed, all browser/worker copies.');
