(function(root){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function parse(text,users,resetExisting){
  const seen=new Set();return String(text).trim().split(/\n/).filter(s=>s.trim()).map(line=>{
   const [raw,...parts]=line.split('\t'),email=raw.trim().toLowerCase(),name=parts.join(' ').trim();
   if(!/^\S+@\S+\.\S+$/.test(email)||email.endsWith('@users.audit.invalid')||!name||name.length>120)throw Error('แต่ละบรรทัดต้องเป็นอีเมล ตามด้วย Tab และชื่อพร้อมตำแหน่ง');
   if(seen.has(email))throw Error('อีเมลซ้ำในรายการ: '+email);seen.add(email);
   const old=users.find(u=>u.email.toLowerCase()===email);
   if(old&&old.role!=='shift_lead')throw Error('ไม่เปลี่ยนบัญชีที่ไม่ใช่ผู้ชี้แจง: '+email);
   return {email,full_name:old?old.full_name:name,action:old?(resetExisting?'reset':'skip'):'create',request_key:crypto.randomUUID(),state:'ready'};
  });
 }
 function mount(host,{users,companies,actor,role,call}){
  const owner=actor();let plan=[];let busy=false;let submitted=false;
  host.innerHTML=`<section class="panel password-account-panel"><p class="eyebrow">ไม่ส่งอีเมล · เฉพาะผู้ดูแลระบบ</p><h2>อีเมล + รหัสผ่านเริ่มต้น</h2><p>สร้างเฉพาะผู้ชี้แจง · หลังสร้างหรือรีเซ็ต ผู้ใช้ต้องเปลี่ยนรหัสก่อนอ่านข้อมูล · บัญชีเดิมไม่สร้างซ้ำ การรีเซ็ตไม่เปลี่ยนชื่อ ตำแหน่ง บริษัท หรือสิทธิ์เดิม</p><label>รายการอีเมลและชื่อพร้อมตำแหน่ง (คั่นด้วย Tab)<textarea data-roster rows="6" placeholder="name@example.com&#9;หัวหน้าผู้ชี้แจง · X1 · ชื่อ" autocomplete="off"></textarea></label><p>บัญชีใหม่เข้าถึง: ${companies.map(esc).join(', ')} · สิทธิ์ผู้ชี้แจงเท่านั้น</p><label><input type="checkbox" data-reset>รีเซ็ตบัญชีผู้ชี้แจงที่มีอยู่ด้วย (ไม่เปลี่ยนสิทธิ์เดิม)</label><button data-preview>ตรวจบัญชี / ทบทวนรายการ</button><p data-plan-summary role="status"></p><div data-plan></div><label>รหัสผ่านเริ่มต้น — ผู้ดูแลกรอกเอง<input type="password" data-password autocomplete="new-password" minlength="9" maxlength="128"></label><p>ไม่เก็บรหัสในประวัติหรือไฟล์ · ผู้ดูแลส่งรหัสให้แต่ละคนผ่านช่องทางที่ปลอดภัย</p><label>เหตุผล<textarea data-reason rows="2" minlength="10" maxlength="2000"></textarea></label><label><input type="checkbox" data-review>ฉันตรวจอีเมล ตำแหน่ง บริษัท และการรีเซ็ตบัญชีเดิมแล้ว และรับรองตัวตนแทนการยืนยันทางอีเมล</label><button data-submit class="primary-button">สร้าง / รีเซ็ตรหัสตามรายการที่ทบทวน</button><p role="alert" data-error></p><p role="status" data-status></p></section>`;
  const q=s=>host.querySelector(s),alive=()=>host.isConnected&&actor()===owner&&role()==='admin';
  const preview=q('[data-preview]'),submit=q('[data-submit]');
  preview.type=submit.type='button';
  host.querySelector('h2').textContent='สร้างบัญชี / รีเซ็ตรหัสผ่านโดยตรง';
  const hint=document.createElement('p');hint.dataset.readyHint='';hint.setAttribute('role','status');
  submit.before(hint);
  const chooser=document.createElement('label');
  chooser.innerHTML='รีเซ็ตผู้ชี้แจงรายคน<select data-existing><option value="">เลือกบัญชีที่มีอยู่ (คงสิทธิ์เดิม)</option>'+users.filter(u=>u.role==='shift_lead').map(u=>`<option value="${esc(u.email)}">${esc(u.full_name||u.email)} · ${esc(u.email)}</option>`).join('')+'</select>';
  q('[data-roster]').closest('label').before(chooser);
  const rosterLabel=q('[data-roster]').closest('label'),newAccountScope=rosterLabel.nextElementSibling;
  function showSingleAccount(single){for(const field of [rosterLabel,newAccountScope,q('[data-reset]').closest('label'),preview])field.hidden=single;}
  function readiness(){
   if(!alive())return {message:'เซสชันหรือสิทธิ์ผู้ดูแลเปลี่ยน กรุณาเข้าสู่ระบบใหม่ ยังไม่ส่งคำขอ'};
   if(busy)return {message:submitted?'กำลังส่งคำขอและรอผลจากเซิร์ฟเวอร์ ไม่ต้องกดซ้ำ':'กำลังตรวจสิทธิ์และทบทวนบัญชี ยังไม่ส่งคำขอ'};
   if(submitted)return {message:plan.some(p=>p.state==='unknown')?'ยังยืนยันผลไม่ได้ ให้ตรวจเลขคำขอที่แสดงก่อนดำเนินการอีกครั้ง ไม่ส่งซ้ำอัตโนมัติ':'ส่งคำขอแล้ว ตรวจผลของแต่ละบัญชีด้านบน ไม่ต้องกดซ้ำ'};
   if(!plan.length)return {message:'ขั้นที่ 1: เลือกบัญชี แล้วกดตรวจบัญชี / ทบทวนรายการ',field:'[data-roster]'};
   const pending=plan.filter(p=>p.action!=='skip');
   if(!pending.length)return {message:'ไม่มีบัญชีที่จะดำเนินการ หากต้องการรีเซ็ตบัญชีเดิม ให้เลือกตัวเลือกรีเซ็ตแล้วทบทวนใหม่',field:'[data-reset]'};
   const missing=[];
   const password=q('[data-password]').value,reason=q('[data-reason]').value.trim();
   if(password.length<9||password.length>128||!/[a-z]/i.test(password)||!/[0-9]/.test(password))missing.push({text:'กรอกรหัสผ่าน 9–128 ตัวที่มีตัวอักษรและตัวเลข',field:'[data-password]'});
   if(reason.length<10||reason.length>2000)missing.push({text:'ระบุเหตุผล 10–2,000 ตัวอักษร',field:'[data-reason]'});
   if(!q('[data-review]').checked)missing.push({text:'ติ๊กยืนยันบัญชีและรับรองตัวตน',field:'[data-review]'});
   if(missing.length)return {message:'ยังไม่ส่งคำขอ: '+missing.map(m=>m.text).join(' · '),field:missing[0].field};
   return {ready:true,message:`พร้อมดำเนินการ ${pending.length} บัญชี · ไม่ส่งอีเมล · บัญชีเดิมคงบทบาทและบริษัทเดิม`};
  }
  function updateReady(){
   const state=readiness();hint.textContent=state.message;submit.disabled=!state.ready;
   submit.textContent=busy&&submitted?'กำลังส่งคำขอ…':submitted?'ส่งคำขอแล้ว — ไม่ส่งซ้ำ':'ยืนยันสร้าง / รีเซ็ตรหัสผ่าน (ไม่ส่งอีเมล)';
   preview.disabled=busy||submitted;
   for(const selector of ['[data-existing]','[data-roster]','[data-reset]'])q(selector).disabled=busy||submitted;
  }
  function drawPlan(){
   const top=q('[data-plan]').scrollTop;
   q('[data-plan-summary]').textContent=`${plan.length} บัญชี · สร้างใหม่ ${plan.filter(p=>p.action==='create').length} · รีเซ็ตบัญชีเดิม ${plan.filter(p=>p.action==='reset').length} · ข้าม ${plan.filter(p=>p.action==='skip').length}`;
   q('[data-plan]').innerHTML='<table><thead><tr><th>ชื่อ / ตำแหน่ง</th><th>อีเมล</th><th>การดำเนินการ / สิทธิ์</th><th>ผล</th></tr></thead><tbody>'+plan.map(p=>{
    const old=users.find(u=>u.email.toLowerCase()===p.email);
    const scope=p.action==='reset'?`<small>คงสิทธิ์เดิม: ${(old?.companies||[]).map(esc).join(', ')||'ตามทะเบียนเดิม'}</small>`:'';
    const state=p.state==='ready'?(p.action==='skip'?'ข้ามบัญชีเดิม · ไม่ส่งคำขอ':'ทบทวนแล้ว · ยังไม่ส่งคำขอ'):p.state==='unknown'?`ยังยืนยันผลไม่ได้ · ตรวจเลขคำขอ ${p.request_key} ก่อนทำซ้ำ`:p.state;
    return `<tr><td>${esc(p.full_name)}</td><td>${esc(p.email)}</td><td>${esc({create:'สร้างใหม่',reset:'รีเซ็ตบัญชีเดิม',skip:'ข้ามบัญชีเดิม'}[p.action])}${scope}</td><td>${esc(state)}</td></tr>`;
   }).join('')+'</tbody></table>';q('[data-plan]').scrollTop=top;updateReady();
  }
  const invalidate=()=>{if(!busy&&!submitted){plan=[];q('[data-review]').checked=false;q('[data-plan]').innerHTML='';q('[data-plan-summary]').textContent='';q('[data-error]').textContent='';updateReady();}};
  q('[data-roster]').oninput=invalidate;q('[data-reset]').onchange=invalidate;
  for(const selector of ['[data-password]','[data-reason]'])q(selector).oninput=updateReady;
  q('[data-review]').onchange=updateReady;
  q('[data-existing]').onchange=()=>{
   if(busy||submitted)return;
   const user=users.find(u=>u.email===q('[data-existing]').value&&u.role==='shift_lead');
   showSingleAccount(!!user);q('[data-password]').value='';
   if(!user){invalidate();return;}
   q('[data-roster]').value=user.email+'\t'+user.full_name;q('[data-reset]').checked=true;invalidate();
   q('[data-reason]').value='รีเซ็ตรหัสผ่านตามคำขอผู้ดูแล โดยคงบทบาทและสิทธิ์บริษัทเดิม';
   return preview.onclick();
  };
  preview.onclick=async()=>{
   if(busy||submitted)return;
   try{
    if(!alive())throw Error('เซสชันหรือสิทธิ์ผู้ดูแลเปลี่ยน กรุณาเข้าสู่ระบบใหม่ ยังไม่ส่งคำขอ');
    busy=true;updateReady();
    const status=await call({action:'status'});
    if(!alive()||!status?.ok||status.can_manage!==true)throw Error('ยังยืนยันสิทธิ์ Admin จากเซิร์ฟเวอร์ไม่ได้ ยังไม่ส่งคำขอ');
    const previous=plan;plan=parse(q('[data-roster]').value,users,q('[data-reset]').checked).map(p=>{
     const old=previous.find(o=>o.email===p.email&&o.action===p.action&&o.full_name===p.full_name);
     return old?{...p,request_key:old.request_key}:p;
    });
    if(!plan.length||plan.length>30)throw Error('เลือก 1–30 บัญชี');
    q('[data-review]').checked=false;q('[data-error]').textContent='';drawPlan();
   }catch(e){plan=[];q('[data-plan]').innerHTML='';q('[data-plan-summary]').textContent='';q('[data-error]').textContent=e.message;}
   finally{busy=false;updateReady();}
  };
  q('[data-submit]').onclick=async()=>{
   if(busy||submitted)return;
   const state=readiness();
   if(!state.ready){q('[data-error]').textContent=state.message;updateReady();if(state.field)q(state.field).focus();return;}
   let password=q('[data-password]').value;const reason=q('[data-reason]').value.trim();
   busy=true;submitted=true;q('[data-error]').textContent='';host.querySelectorAll('input,textarea,select,button').forEach(e=>e.disabled=true);updateReady();
   try{
    for(const p of plan){if(!alive())throw Error('ผู้ใช้หรือสิทธิ์เปลี่ยน หยุดรายการที่เหลือ');if(p.action==='skip'||p.state!=='ready')continue;
     p.state='กำลังส่งคำขอ · รอผลเซิร์ฟเวอร์';drawPlan();
     try{const result=await call({email:p.email,full_name:p.full_name,action:p.action,request_key:p.request_key,password,companies,reason,reviewed:true});if(!result?.ok)throw Error('ยังยืนยันผลไม่ได้');p.state=result.replayed?'สำเร็จจากคำขอเดิม ไม่ทำซ้ำ':'สำเร็จ · รอเปลี่ยนรหัสครั้งแรก';}
     catch(e){p.state='unknown';throw e;}finally{drawPlan();}
    }
    q('[data-status]').textContent='เสร็จแล้ว ไม่ส่งอีเมล ไม่เปลี่ยนยอดหรือเคส';
   }catch(e){q('[data-error]').textContent=e.message+' · หยุดรายการถัดไป ไม่ส่งซ้ำอัตโนมัติ';}
   finally{password='';q('[data-password]').value='';q('[data-review]').checked=false;busy=false;updateReady();}
  };
  updateReady();
 }
 root.PasswordAccounts={parse,mount};if(typeof module!=='undefined')module.exports=root.PasswordAccounts;
})(typeof window==='undefined'?globalThis:window);
