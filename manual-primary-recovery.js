(function(root){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function open(id,opts){
  const actor=opts.actor(),role=opts.role();
  if(!actor||!['lead','admin'].includes(role))throw Error('เฉพาะหัวหน้า/ผู้ดูแลที่มีสิทธิ์เดิม');
  const p=await opts.preview(id);
  if(opts.actor()!==actor||opts.role()!==role)throw Error('ผู้ใช้หรือสิทธิ์เปลี่ยน');
  const d=root.document.createElement('dialog');d.className='manual-primary-dialog';
  d.innerHTML=`<div class="manual-final-content"><h2>คืนผลหลักเดิมที่ยืนยันแล้ว</h2><p>${esc(p.company)} · ${esc(p.date)}</p><p>${esc(p.matched)} คู่ · อ้างเคสเดิม ${esc(p.case_count)} รายการ · ไฟล์ ${esc(p.file_count)} ไฟล์</p><p>คืนการแสดงผลเดิมบนเว็บและ Excel โดยไม่รันใหม่ ไม่สร้างเคส และไม่อนุมัติหรือปิดเคส</p>${!p.allowed?`<p role="alert">${esc((p.problems||[]).join(' · '))}</p>`:''}<label><input data-recovery-reviewed type="checkbox" ${!p.allowed?'disabled':''}> ตรวจผลเดิมที่จะคืนแล้ว</label><p data-recovery-error role="alert"></p></div><footer><button data-recovery-cancel>ยกเลิก</button><button data-recovery-save class="primary" disabled>คืนผลหลักเดิม ${esc(p.matched)} คู่</button></footer>`;
  root.document.body.appendChild(d);let busy=false,submitted=false;
  const same=()=>opts.actor()===actor&&opts.role()===role;
  const save=d.querySelector('[data-recovery-save]'),check=d.querySelector('[data-recovery-reviewed]');
  check.onchange=()=>{save.disabled=busy||submitted||!p.allowed||!check.checked||!same();};
  d.querySelector('[data-recovery-cancel]').onclick=()=>{if(!busy){d.close();d.remove();}};
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault();else d.remove();});
  save.onclick=async()=>{
   if(busy||submitted||!same()||!p.allowed||!check.checked)return;
   busy=true;submitted=true;save.disabled=true;check.disabled=true;
   try{const saved=await opts.restore({p_id:id,p_token:p.token});d.close();d.remove();await opts.onRestored?.(saved);}
   catch(e){d.querySelector('[data-recovery-error]').textContent='ยังยืนยันการคืนผลไม่ได้ กรุณาโหลดสถานะล่าสุดก่อนลองใหม่: '+e.message;}
   finally{busy=false;}
  };
  d.showModal();return d;
 }
 root.ManualPrimaryRecovery={open};if(typeof module!=='undefined')module.exports=root.ManualPrimaryRecovery;
})(typeof window==='undefined'?globalThis:window);
