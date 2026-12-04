(function(root){
 'use strict';
 const F=root.FinanceReport,N=v=>v==null?'—':Number(v).toLocaleString('th-TH',{maximumFractionDigits:2}),money=v=>v==null?'—':Number(v).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
 const text=(x,y,t,size=20,color='#19344e',extra='')=>`<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${extra}>${F.esc(t)}</text>`;
 const box=(x,y,w,h,color='#fff',rx=16)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${color}"/>`;
 function wrap(value,max){const chars=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('th',{granularity:'grapheme'}).segment(String(value))].map(s=>s.segment):Array.from(String(value));const out=[];let line='';for(const c of chars){if(c==='\n'||Array.from(line).length>=max){out.push(line);line='';}if(c!=='\n')line+=c;}out.push(line);return out;}
 const paragraph=(x,y,value,max,size=20,color='#526b82')=>wrap(value,max).map((s,i)=>text(x,y+i*(size+6),s,size,color)).join('');
 function coverageSheet(m){const by=new Map(m.all.map(r=>[r.company+'|'+r.date,r]));return {name:'ตรวจความครบถ้วนรายวัน',headers:['บริษัท','วันที่','ผลตรวจความครบถ้วน','แถวที่อ่านได้','แถวคาดหวัง','แหล่งรายงาน','เหตุผล'],rows:F.dates(m.from,m.to).flatMap(date=>m.companies.map(company=>{const r=by.get(company+'|'+date);return [company,date,r?.complete?'ผ่านเกณฑ์ครบ':r?.deposit!=null&&r?.withdraw!=null?'มีตัวเลขอ้างอิง / ยังไม่ครบ':'ยังไม่มีตัวเลขที่ยืนยันได้',r?.count??null,r?.expected??null,r?.source_mode==='bo_source_report'?'รายงาน BO ต้นทาง':'อ้างอิงผลกระทบยอด',r?.reason||'ยังไม่มีผลอ่านในขอบเขตนี้'];}))};}
 function summarySvg(m,meta={}){
  const a=m.overall,rows=m.company,H=1460+rows.length*56,W=1600;
  let s=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#eef3f8"/><g font-family="Tahoma, sans-serif">`;
  s+=box(0,0,W,190,'#102f50',0)+text(52,52,'AUDIT AI  /  FINANCE OVERVIEW',20,'#9fcaff')+text(52,103,'ภาพรวมการเงิน BO',40,'#fff','font-weight="700"')+text(52,146,F.periodLabel(m.from,m.to),23,'#e2edfa')+text(1548,52,`${m.companies.length} บริษัท`,23,'#fff','text-anchor="end"');
  s+=box(40,212,1520,114,a.complete?'#def2e9':'#fff0d4')+text(64,250,a.complete?'ข้อมูลผ่านเกณฑ์ครบในช่วงที่เลือก':'ข้อมูลบางส่วน · ใช้เฉพาะยอดที่อ่านได้',25,a.complete?'#156747':'#865700','font-weight="700"')+text(64,287,`ผ่านเกณฑ์ ${N(a.covered)} / ${N(a.expected)} บริษัท–วัน · ยังไม่ผ่าน ${N(a.expected-a.covered)} บริษัท–วัน`,22)+text(1536,287,'ไม่เติมศูนย์แทนข้อมูลที่ขาด',19,'#865700','text-anchor="end"');
  const cards=[['ยอดฝาก BO',money(a.deposit),'บาท · '+N(a.deposits)+' รายการ','#1664c2'],['ยอดถอน BO',money(a.withdraw),'บาท · '+N(a.withdrawals)+' รายการ','#087f82'],['ฝาก − ถอน',money(a.net),'บาท · ไม่ใช่รายได้หรือกำไร','#19344e'],['รายการ BO ที่อ่านได้',N(a.count),'รายการ · ผู้ใช้–บริษัท '+N(a.userCount),'#19344e']];
  cards.forEach((c,i)=>{const x=40+i*386;s+=box(x,348,362,162)+text(x+22,383,c[0],21,'#526b82')+text(x+22,433,c[1],29,c[3],'font-weight="700"')+text(x+22,479,c[2],17,'#526b82');});
  const maximum=Math.max(1,...m.daily.flatMap(r=>[r.deposit??0,r.withdraw??0])),unit=maximum>=1e6?1e6:maximum>=1e3?1e3:1,unitLabel=unit===1e6?'ล้านบาท':unit===1e3?'พันบาท':'บาท';
  s+=box(40,534,1520,410)+text(68,577,'แนวโน้มยอดฝากและถอนรายวัน',26,'#19344e','font-weight="700"')+text(1130,576,'● ฝาก',20,'#1664c2')+text(1250,576,'● ถอน',20,'#087f82')+text(68,610,'หน่วย: '+unitLabel+' · เส้นประ = วันข้อมูลยังไม่ครบ · ช่องว่าง = ไม่มีตัวเลข',18,'#526b82');
  const ds=m.daily,max=maximum,x0=150,y0=650,pw=1330,ph=206;
  for(let i=0;i<=4;i++){const y=y0+ph-i*ph/4;s+=`<path d="M${x0},${y}H${x0+pw}" stroke="#dce6ef"/>`+text(x0-18,y+6,N(max*i/4/unit),16,'#526b82','text-anchor="end"');}
  for(const [key,color] of [['deposit','#1664c2'],['withdraw','#087f82']])ds.forEach((r,i)=>{if(r[key]==null)return;const x=x0+(ds.length===1?pw/2:i*pw/(ds.length-1)),y=y0+ph-r[key]/max*ph,p=ds[i-1];if(p&&p[key]!=null){const px=x0+(i-1)*pw/(ds.length-1),py=y0+ph-p[key]/max*ph;s+=`<path d="M${px},${py}L${x},${y}" fill="none" stroke="${color}" stroke-width="3" ${!r.complete||!p.complete?'stroke-dasharray="8 6"':''}/>`;}s+=`<circle cx="${x}" cy="${y}" r="4" fill="${color}"/>`;});
  ds.forEach((r,i)=>{if(i===0||i===ds.length-1||i%Math.max(1,Math.ceil(ds.length/7))===0)s+=text(x0+(ds.length===1?pw/2:i*pw/(ds.length-1)),894,r.date.slice(5),17,'#526b82','text-anchor="middle"');});
  s+=text(68,926,'รายละเอียดรายวัน รายบริษัท และเหตุผลที่ยังไม่ครบ อยู่ในชุด PNG ครบทุกหน้า',18,'#526b82');
  let y=968;s+=box(40,y,1520,120+rows.length*56)+text(68,y+43,'เปรียบเทียบบริษัท · ยอดที่อ่านได้',27,'#19344e','font-weight="700"');y+=66;
  s+=box(60,y,1480,44,'#e7eff8',6);const xs=[78,530,822,1100,1395];['บริษัท','ฝาก (บาท)','ถอน (บาท)','ฝาก − ถอน (บาท)','วันที่ผ่านเกณฑ์'].forEach((v,i)=>{s+=text(xs[i],y+29,v,18,'#526b82',i?'text-anchor="end"':'');});y+=54;
  rows.forEach((r,i)=>{s+=box(60,y-2,1480,52,i%2?'#f2f6fa':'#fff',4)+text(xs[0],y+29,r.company,23,'#19344e','font-weight="700"');[money(r.deposit),money(r.withdraw),money(r.net),N(r.covered)+' / '+N(r.expected)].forEach((v,j)=>{s+=text(xs[j+1],y+29,v,22,j===3&&!r.complete?'#9b6200':'#19344e','text-anchor="end"');});y+=56;});
  y+=48;s+=text(60,y,'ข้อสังเกตสำหรับผู้บริหาร',26,'#19344e','font-weight="700"');y+=36;
  const insights=(meta.analysis||[]).filter(t=>!t.startsWith('ข้อมูล')&&!t.startsWith('ฝาก−ถอน')).slice(0,3);
  for(const insight of insights){const chunks=wrap('• '+insight,118);s+=chunks.map((v,i)=>text(62,y+i*28,v,19)).join('');y+=chunks.length*28+10;}
  s+=text(52,H-68,'ยอดฝาก−ถอนเป็นกระแส BO ไม่ใช่กำไร · ผู้ใช้–บริษัทไม่ซ้ำ ไม่ใช่จำนวนบุคคลทั้งเครือ',18,'#526b82')+text(52,H-36,'อ่าน '+(meta.readAt||'—')+' · ส่งออก '+(meta.exportedAt||'—'),16,'#526b82')+text(1548,H-36,'สรุป 1/1 · รายละเอียดแยกใน ZIP',16,'#526b82','text-anchor="end"');return s+'</g></svg>';
 }
 function tablePages(sheets){
  const pages=[];
  sheets.forEach((sheet,si)=>{const anchors=sheet.headers.length>6?[0,1]:[],rest=sheet.headers.map((_,i)=>i).filter(i=>!anchors.includes(i)),groups=[];for(let i=0;i<rest.length;i+=6)groups.push([...anchors,...rest.slice(i,i+6)]);
   groups.forEach((columns,gi)=>{const width=1520/columns.length,max=Math.max(10,Math.floor((width-24)/10)),head=columns.map(i=>wrap(sheet.headers[i],max)),headerHeight=30+Math.max(...head.map(v=>v.length))*24;
    let start=0;do{let end=start,used=0,heights=[];while(end<sheet.rows.length){const height=26+Math.max(...columns.map(i=>wrap(cell(sheet.rows[end][i]),max).length))*24;if(height>1600-headerHeight)throw Error('ข้อความในเซลล์ยาวเกินหน้าภาพ กรุณาใช้ Excel');if(end>start&&(used+height>1200||end-start>=24))break;heights.push(height);used+=height;end++;}
     pages.push({sheet,table:si+1,part:gi+1,parts:groups.length,columns,start,end,heights,headerHeight,width,max,height:340+headerHeight+used});start=end;
    }while(start<sheet.rows.length);
   });
  });return pages.map((p,i)=>({...p,page:i+1,total:pages.length,name:`table-${String(p.table).padStart(2,'0')}-part-${p.part}-rows-${p.start+1}-${p.end}.png`}));
 }
 const cell=v=>v==null?'—':typeof v==='number'?N(v):String(v);
 function tableSvg(p,meta={}){
  const {sheet,columns,start,end,height:H,width,max}=p;let s=`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="${H}" viewBox="0 0 1600 ${H}"><rect width="100%" height="100%" fill="#eef3f8"/><g font-family="Tahoma, sans-serif">`;
  s+=box(0,0,1600,148,'#102f50',0)+text(40,44,'AUDIT AI / '+sheet.name,27,'#fff','font-weight="700"')+text(40,82,meta.scope||'',19,'#e2edfa')+text(40,119,`หน้า ${p.page}/${p.total} · แถว ${sheet.rows.length?start+1:0}–${end}/${sheet.rows.length} · กลุ่มคอลัมน์ ${p.part}/${p.parts}`,19,'#e2edfa');
  s+=text(40,185,'ยอดที่อ่านได้ · — คือไม่มีข้อมูลหรือยังคำนวณไม่ได้ · ไม่ใช่ยอดศูนย์ · ไม่แสดงรหัสลูกค้า',18,'#526b82');
  let y=210;[columns.map(i=>sheet.headers[i]),...sheet.rows.slice(start,end).map(r=>columns.map(i=>cell(r[i])))].forEach((r,ri)=>{const h=ri===0?p.headerHeight:p.heights[ri-1];s+=box(40,y,1520,h,ri===0?'#dce8f5':ri%2?'#fff':'#f6f9fc',0);r.forEach((v,ci)=>{s+=paragraph(52+ci*width,y+28,v,max,18,ri===0?'#19344e':'#284660');});y+=h;});
  s+=text(40,H-65,'ขอบเขต: '+(meta.period||''),17,'#526b82')+text(40,H-35,'อ่าน '+(meta.readAt||'—')+' · ส่งออก '+(meta.exportedAt||'—'),16,'#526b82');return s+'</g></svg>';
 }
 root.FinanceReportImage={summarySvg,coverageSheet,tablePages,tableSvg};if(typeof module!=='undefined')module.exports=root.FinanceReportImage;
})(typeof window==='undefined'?globalThis:window);
