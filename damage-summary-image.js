(function(root){
 'use strict';
 const D=typeof DamageSummary!=='undefined'?DamageSummary:require('./damage-summary.js');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>Number(v).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
 function model(rows,meta){
  if(rows.some(r=>D.classify(r.cause).observation&&D.cents(r.amount)!==0))throw Error('ข้อสังเกตต้องเป็น 0 บาท กรุณาตรวจทะเบียน');
  const summary=D.summarize(rows);if(summary.issues.length)throw Error('ข้อมูลยอดหรือรหัสไม่ครบ จึงยังส่งออกสรุปไม่ได้');
  const unique=[...new Map(rows.map(r=>[r.dbId||r.id,r])).values()],financial=unique.filter(r=>!D.classify(r.cause).observation);
  let approved=0,paid=0,net=0,pending=0;
  for(const r of financial){const t=D.collectionTotals(r);if(t.net===null){pending++;continue;}approved+=Math.round(t.approved*100);paid+=Math.round(t.paid*100);net+=Math.round(t.net*100);}
  const companies=[...new Set([...(meta.companies||[]),...unique.map(r=>r.company)])].sort().map(company=>{const s=D.summarize(unique.filter(r=>r.company===company));return {company,count:s.groups.reduce((n,g)=>n+g.count,0),amount:s.total};});
  const times=unique.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(r.time||'')).map(r=>r.date+' '+r.time).sort();
  const top=[...companies].sort((a,b)=>b.amount-a.amount)[0],category=[...summary.groups].sort((a,b)=>b.amount-a.amount)[0];
  const analysis=[unique.length?`พบความเสียหายจริง ${financial.length} รายการ และข้อสังเกต 0 บาท ${unique.length-financial.length} รายการ`:'ไม่พบรายการที่ยืนยันในช่วงและตัวกรองที่เลือก',
   top?.amount>0?`บริษัทที่มียอดบันทึกสูงสุด: ${top.company} ${money(top.amount)} บาท (${(top.amount/summary.total*100).toFixed(1)}% ของยอดในช่วง)`:'ยังไม่มียอดความเสียหายที่บันทึกในช่วงนี้',
   category?.amount>0?`ประเภทที่มียอดสูงสุด: ${category.label} ${money(category.amount)} บาท`:'',
   pending?`ยอดเรียกเก็บ/รับคืนยังรอยืนยัน ${pending} เคส; ยอดที่ยืนยันแล้วด้านล่างเป็นเพียงยอดบางส่วน`:'ยอดรับคืนอ้างอิงเฉพาะรายการที่ตรวจหลักฐานแล้ว',
   times.length?`เวลาเหตุที่ระบุ: ${times[0]} ถึง ${times.at(-1)} (เวลาไทย) · มีเวลา ${times.length}/${unique.length} รายการ`:'ยังไม่มีเวลาเกิดเหตุที่ระบุครบ; ไม่ประมาณช่วงเวลาแทนข้อมูลที่ขาด'].filter(Boolean);
  return {...meta,summary,companies,analysis,count:unique.length,financial:financial.length,observations:unique.length-financial.length,approved:approved/100,paid:paid/100,net:net/100,pending};
 }
 function svg(m){
  let y=48,body='';const W=1400,wrap=s=>String(s).match(/.{1,100}/gu)||[''];
  const text=(x,v,size=20,color='#17314b')=>{body+=`<text x="${x}" y="${y}" font-family="Tahoma, sans-serif" font-size="${size}" fill="${color}">${esc(v)}</text>`;};
  const line=(v,size=20)=>{for(const t of wrap(v)){text(40,t,size);y+=32;}};
  line('Audit AI · สรุปความเสียหาย',30);y+=10;
  line(`ช่วงเกิดเหตุ ${m.from} 00:00 ถึง ${m.to} 23:59 น. (เวลาไทย)`,24);
  line(`บริษัท: ${m.scope} · ${m.companies.map(c=>c.company).join(', ')}`,18);
  line(m.filters,18);line(`ข้อมูล ณ ${m.readAt} · ส่งออก ${m.exportedAt}`,17);y+=12;
  const cards=[['ยอดเสียหายที่บันทึก',money(m.summary.total)+' บาท'],['ความเสียหายจริง',m.financial+' รายการ'],['ข้อสังเกต 0 บาท',m.observations+' รายการ']];
  cards.forEach(([label,value],i)=>{const x=40+i*445;body+=`<rect x="${x}" y="${y}" width="425" height="110" rx="12" fill="#e7f1fc"/>`;const old=y;y+=32;text(x+18,label,18);y+=42;text(x+18,value,28);y=old;});y+=150;
  line('ข้อสังเกตจากข้อมูลในช่วงที่เลือก',24);m.analysis.forEach(s=>line('• '+s,19));y+=18;
  line('ยอดเรียกเก็บและรับคืนที่ยืนยันแล้ว',24);
  line(`อนุมัติ ${money(m.approved)} · รับคืน ${money(m.paid)} · คงเหลือ ${money(m.net)} บาท`,22);
  line(m.pending?`ยังรอยืนยัน ${m.pending} เคส — ยอดนี้ยังไม่ใช่ยอดสุทธิครบทั้งหมด`:'สมุดยอดครบสำหรับรายการที่เลือก',18);y+=20;
  const table=(title,headers,rows)=>{line(title,24);const xs=[40,710,930];body+=`<rect x="30" y="${y-22}" width="1340" height="40" fill="#dcecff"/>`;headers.forEach((v,i)=>text(xs[i],v,18));y+=42;rows.forEach((r,j)=>{body+=`<rect x="30" y="${y-24}" width="1340" height="40" fill="${j%2?'#ffffff':'#f3f7fc'}"/>`;r.forEach((v,i)=>text(xs[i],v,18));y+=40;});y+=28;};
  table('แยกตามบริษัท',['บริษัท','รายการ','ยอดที่บันทึก (บาท)'],m.companies.map(c=>[c.company,c.count,money(c.amount)]));
  table('แยกตามประเภท',['ประเภท','รายการ','ยอดที่บันทึก (บาท)'],m.summary.groups.map(g=>[g.label,g.count,money(g.amount)]));
  line('สถานะการเงินและรับคืนเป็นปัจจุบัน ณ เวลาอ่านข้อมูล · ยึดวันเกิดเหตุเป็นช่วงรายงาน',17);
  line('ภาพสรุปตามตัวกรอง · รายละเอียดรายเคสและหลักฐานดูในระบบ/Excel',17);
  const H=y+30;return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>${body}</svg>`;
 }
 root.DamageSummaryImage={model,svg};if(typeof module!=='undefined')module.exports=root.DamageSummaryImage;
})(typeof window==='undefined'?globalThis:window);
