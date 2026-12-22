import fs from 'node:fs';import assert from 'node:assert/strict';
const {Window}=await import(process.argv[2]);const window=new Window();globalThis.window=window;
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
await import('../manual-primary-recovery.js');let writes=0,reloaded=0,finish;let role='admin';
const opts={actor:()=> 'synthetic-admin',role:()=>role,preview:async()=>({company:'3NF',date:'2026-01-02',matched:7,case_count:2,file_count:2,token:'scoped-token',allowed:true}),restore:async payload=>{assert.deepEqual(payload,{p_id:'synthetic',p_token:'scoped-token'});writes++;await new Promise(r=>finish=r);return {restored:true};},onRestored:async()=>{reloaded++;}};
const d=await window.ManualPrimaryRecovery.open('synthetic',opts),check=d.querySelector('[data-recovery-reviewed]'),save=d.querySelector('[data-recovery-save]');
assert.equal(save.disabled,true);check.checked=true;check.dispatchEvent(new window.Event('change'));assert.equal(save.disabled,false);
const first=save.onclick();await save.onclick();assert.equal(writes,1);assert.equal(save.disabled,true);finish();await first;assert.equal(reloaded,1);assert.equal(d.isConnected,false);
role='audit_assistant';await assert.rejects(window.ManualPrimaryRecovery.open('synthetic',opts),/เฉพาะหัวหน้า/);
role='admin';const denied=await window.ManualPrimaryRecovery.open('synthetic',{...opts,preview:async()=>({...await opts.preview(),allowed:false,problems:['source changed']})});assert.equal(denied.querySelector('[data-recovery-reviewed]').disabled,true);await denied.querySelector('[data-recovery-save]').onclick();assert.equal(writes,1);
const source=fs.readFileSync('supabase.js','utf8');assert.match(source,/primaryUnavailable:error\.manualPrimary/);assert.match(source,/error\.manualPrimary=primary/);
assert.match(fs.readFileSync('mc8-live-sheets.js','utf8'),/opts\.onRestorePrimary\(data\.primaryUnavailable\.id/);
// Exercise the actual empty-sheet mount: the recovery handler must be bound
// before the normal no-run early return, not merely render a visible button.
globalThis.document=window.document;await import('../mc8-live-sheets.js');
const host=window.document.createElement('div');window.document.body.appendChild(host);let opened=0,refreshed;
window.MC8LiveSheets.mount(host,{company:'3NF',date:'2026-01-02',signedIn:()=>true,
 load:async()=>({run:null,cases:[],complete:false,primaryUnavailable:{id:'accepted-original'},primaryError:'head changed'}),
 onRestorePrimary:async(id,reload)=>{assert.equal(id,'accepted-original');assert.equal(typeof reload,'function');opened++;refreshed=reload;}});
await new Promise(r=>setImmediate(r));const recoveryButton=host.querySelector('#mc8-restore-primary');
assert(recoveryButton);assert.equal(typeof recoveryButton.onclick,'function');await recoveryButton.onclick();assert.equal(opened,1);assert.equal(recoveryButton.disabled,false);assert.equal(writes,1,'opening recovery never submits it');
await refreshed();assert.equal(typeof host.querySelector('#mc8-restore-primary').onclick,'function','reload preserves recovery on an unavailable result');
window.MC8LiveSheets.mount(host,{company:'3NF',date:'2026-01-02',signedIn:()=>true,
 load:async()=>({run:null,cases:[],complete:false,primaryUnavailable:{id:'accepted-original'},primaryError:'head changed'}),
 onRestorePrimary:async()=>{throw Error('preview unavailable');}});
await new Promise(r=>setImmediate(r));await host.querySelector('#mc8-restore-primary').onclick();assert.match(host.textContent,/preview unavailable/,'preview failure is visible on the empty sheet');
delete globalThis.document;
window.happyDOM.cancelAsync();delete globalThis.window;console.log('PASS primary recovery UI: explicit review, role gate, exact token, one write, no retry after uncertainty, preserved stale-primary explanation.');
