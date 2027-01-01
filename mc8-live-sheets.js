/* Read-only Audit workbook view of persisted reconciliation evidence. */
(function(root){
  'use strict';
  const lateBblDisplay=root.LateBblDisplay||(typeof require==='function'?require('./late-bbl-display.js'):null);
  const auditPolicy=root.AuditVisiblePolicy||(typeof require==='function'?require('./audit-visible-policy.js'):null);
  const registryCatalog=root.Registry||(typeof require==='function'?require('./registry.js'):null);
  const COMPANIES=Object.freeze(['3NF','3XB','MC8','MR9','PS8','UR9','AT4','FR8','SK8','UFABET7M']);
  const BASE_SHEETS=Object.freeze(['AT ถ','AT ฝ','AZ ถ','AZ ฝ','CP ถ','CP ฝ','M ถ','M ฝ']);
  const LOCALPAY_SHEETS=Object.freeze(['LP ถ','LP ฝ']);
  const ANT_SHEETS=Object.freeze(['ANT ถ','ANT ฝ']);
  const BORROW_SHEET='ยืม PM บริษัทอื่น';
  const isBorrowAccount=(value,company)=>XB_COMPANIES.includes(company)&&(/ยืม\s*PM\s*(?:บ้านอื่น|บริษัทอื่น|ต่างบริษัท)/i.test(String(value||''))
    ||company==='MR9'&&/บัญชี\s*PM\s*บ้านอื่น/i.test(String(value||'')));
  const combinedBorrow=row=>['3XB','MR9'].includes(row.company)&&isBorrowAccount(row.boAccountLabel||row.account,row.company);
  const XB_COMPANIES=Object.freeze(['3XB','MC8','MR9','PS8','UR9']);
  const INFORMATION_COMPANIES=Object.freeze([...XB_COMPANIES,'UFABET7M']);
  const SEVEN_M_BORROW_SHEET='บัญชีPM บ้านอื่น(ยืม)';
  const MANUAL_ACCOUNTS=Object.freeze({FR8:['999999999999'],AT4:['0000000009'],SK8:['1111111111','2222222222']});
  const MANUAL_SHEETS=Object.freeze(Object.values(MANUAL_ACCOUNTS).flat().map(account=>`${account} : Manual`));
  const isSourceSheet=name=>name===BORROW_SHEET||name===SEVEN_M_BORROW_SHEET||MANUAL_SHEETS.includes(name);
  function sourceSheets(company){return XB_COMPANIES.includes(company)?[BORROW_SHEET]:isSevenM(company)?[SEVEN_M_BORROW_SHEET]:(MANUAL_ACCOUNTS[company]||[]).map(account=>`${account} : Manual`);}
  function sourceSheetOf(row){
    const account=String(row?.boAccountLabel||row?.account||'').trim(),company=row?.company;
    if(isBorrowAccount(account,company))return BORROW_SHEET;
    if(isSevenM(company)&&/^บัญชี\s*PM\s*บ้านอื่น\s*\(\s*ยืม\s*\)/i.test(account))return SEVEN_M_BORROW_SHEET;
    const manual=account.match(/^(\d+)\s*:\s*Manual$/i);
    return manual&&MANUAL_ACCOUNTS[company]?.includes(manual[1])?`${manual[1]} : Manual`:'';
  }
  const SEVEN_M_SHEETS=Object.freeze(['AT ถ','AT ฝ','CP ถ','CP ฝ','CY ถ','CY ฝ','AZ ฝ','M ถ','M ฝ','LO ถ','LO ฝ']);
  const SYS123_SHEETS=Object.freeze(['AT ถ','AT ฝ','AZ ฝ','CP ถ','CP ฝ','CY ถ','CY ฝ','LP ถ','LP ฝ']);
  const SHEETS=Object.freeze([...new Set([...BASE_SHEETS,...LOCALPAY_SHEETS,...ANT_SHEETS,...SEVEN_M_SHEETS,...SYS123_SHEETS,'ASKMEPAY ฝ',BORROW_SHEET,SEVEN_M_BORROW_SHEET,...MANUAL_SHEETS])]);
  const AUDIT_HEADERS=Object.freeze(['เงื่อนไขที่จับคู่','ต่างเวลา','ผลต่างยอด','สถานะ Audit']);
  const BO_HEADERS=Object.freeze(['รหัส','เวลา','ประเภท','ประเภทดำเนินการ','ยูสเซอร์','ธนาคาร','จำนวน','จำนวนที่ได้รับ','ค่าธรรรมเนียม','เวลาทำรายการ','หมายเหตุ','ผู้ดำเนินการ']);
  const BO_COMPACT_HEADERS=Object.freeze(['เวลา','ประเภท','ยูสเซอร์','บัญชี','บัญชีบริษัท','ยอดเงิน','โบนัส','โน้ต','ผู้ดำเนินการ','แก้ไข']);
  const SEVEN_M_LEFT=Object.freeze({
    'AT ถ':['วันที่','Ref','Username','ธนาคาร','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ','แจ้งถอน','P2P จ่าย','Progress','Status'],
    'AT ฝ':['วันที่','Ref','Username','ธนาคาร','สร้างฝาก','โอนจริง','Status'],
    'CP ถ':['วันที่ทำรายการ','วันเวลาอัพเดต','Ref Id','ธนาคาร','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ','ยูสเซอร์','จำนวนเงิน','ค่าธรรมเนียม','รวมหักเงิน','สถานะ'],
    'CP ฝ':['วันที่ทำรายการ','Ref Id','user ที่ฝาก','จำนวนที่ฝาก','จำนวนที่ได้รับ','เลขบัญชีที่โอน','ธนาคารต้นทาง','สถานะ'],
    'CY ถ':['วันที่ทำรายการ','วันเวลาอัพเดต','Ref Id','ธนาคาร','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ','ยูสเซอร์','จำนวนเงิน','ค่าธรรมเนียม','รวมหักเงิน','สถานะ'],
    'CY ฝ':['วันที่ทำรายการ','Ref Id','user ที่ฝาก','จำนวนเงิน','เลขบัญชีที่โอน','ธนาคารต้นทาง','สถานะ'],
    'AZ ฝ':['วันที่ทำรายการ','Ref Id','Payment Id','user ที่ฝาก','จำนวนเงิน','เลขบัญชีที่โอน','ธนาคารต้นทาง','สถานะ'],
    'M ถ':['วันที่ทำรายการ','วันเวลาอัพเดต','Ref Id','Payment Id','ธนาคาร','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ','ยูสเซอร์','จำนวนเงิน','ค่าธรรมเนียม','รวมหักเงิน','สถานะ'],
    'M ฝ':['วันที่ทำรายการ','Ref Id','Payment Id','user ที่ฝาก','จำนวนเงิน','เลขบัญชีที่โอน','ธนาคารต้นทาง','สถานะ'],
    'LO ถ':['วันที่ทำรายการ','วันเวลาอัพเดต','Ref Id','Payment Id','ธนาคาร','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ','ยูสเซอร์','จำนวนเงิน','ค่าธรรมเนียม','รวมหักเงิน','สถานะ'],
    'LO ฝ':['วันที่ทำรายการ','Ref Id','Payment Id','user ที่ฝาก','จำนวนเงิน','เลขบัญชีที่โอน','ธนาคารต้นทาง','สถานะ'],
  });
  const SYS123_LEFT=Object.freeze({
    'AT ถ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินถอน','สถานะ'],
    'AT ฝ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินฝาก','สถานะ'],
    'AZ ฝ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินฝาก','สถานะ'],
    'CP ถ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินถอน','สถานะ'],
    'CP ฝ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินฝาก','สถานะ'],
    'CY ถ':['วัน/เวลา','รหัสสมาชิก','จำนวนเงินถอน','สถานะ'],
    'CY ฝ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินฝาก','สถานะ'],
    'LP ถ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินถอน','สถานะ'],
    'LP ฝ':['วัน/เวลา','รหัสสมาชิก','เลขบัญชีสมาชิก','จำนวนเงินฝาก','สถานะ'],
  });
  const ALL_HEADERS=Object.freeze(['STM/PM · วัน / เวลา','STM/PM · ยอด','STM/PM · บัญชีลูกค้า','STM/PM · ท้าย 4','STM/PM · ธนาคารลูกค้า','STM/PM · ชื่อ / User','STM/PM · User','STM/PM · อ้างอิง','STM/PM · รายละเอียดต้นฉบับ','BO · วัน / เวลา','BO · ยอด','BO · บัญชีลูกค้า','BO · ท้าย 4','BO · ธนาคารลูกค้า','BO · ชื่อ / User','BO · User','BO · อ้างอิง','BO · รายละเอียดต้นฉบับ','ผลตรวจระบบ','สถานะ Audit','เลขเคส','บัญชีบริษัท / Provider','ประเภท','ต่างเวลา','เหตุผลระบบ','หมายเหตุ Audit','เอกสารอ้างอิง','ผลต่างยอด','สถานะสำหรับเทียบทีมกระทบมือ']);
  const STATEMENT_HEADERS=Object.freeze(['ลำดับ','บริษัท','วันที่','บัญชี Statement','ประเภท','วัน / เวลา Statement','ยอด Statement','บัญชีลูกค้า','ท้าย 4','ธนาคาร','ชื่อ / User Statement','เลขอ้างอิง Statement','วัน / เวลา BO','ยอด BO','User BO','ชื่อ / User BO','เลขอ้างอิง BO','ต่างเวลา','เงื่อนไขที่จับคู่','ผลต่างยอด','สถานะ Audit']);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const numeric=v=>v===null||v===undefined||typeof v==='boolean'||String(v).trim()===''?null:Number.isFinite(Number(v))?Number(v):null;
  const cents=v=>{const n=numeric(v);return n===null?null:Math.round(n*100);};
  const money=v=>v===null||v===undefined||v===''?'—':numeric(v)===null?'อ่านยอดไม่ได้':Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const moneyCents=v=>money(v/100);
  const slots=new WeakMap(),remembered={date:'',company:''};
  // A case action can remount the workbook. Keep the opened BO account within
  // its company and business date so the next case remains in the same view.
  const viewStates=new Map();

  function displayedCaseCode(item,fallbackCompany='',fallbackDate=''){
    if(root.AuditDisplay?.caseCode)return root.AuditDisplay.caseCode(item,fallbackCompany,fallbackDate);
    const code=String(item?.code||item?.id||'').trim();
    const date=String(item?.business_date||item?.date||fallbackDate||'').slice(0,10);
    const legacy=code.match(/^EX-(\d+)(?:$|-C)/i);
    if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&legacy){
      const ordinal=Number(legacy[1])-3000;
      if(ordinal>0&&ordinal<=999){
        const rawCompany=String(item?.company||fallbackCompany||'').trim().toUpperCase();
        const company=rawCompany==='UFABET7M'?'7M':rawCompany;
        return `${company}-${date.slice(8,10)}.${date.slice(5,7)}.${date.slice(0,4)}-${String(ordinal).padStart(3,'0')}`;
      }
    }
    return code;
  }

  function directionOf(value){const s=String(value||'').trim().toLowerCase();return s==='deposit'||s==='ฝาก'?'deposit':s==='withdraw'||s==='ถอน'?'withdraw':s;}
  function providerOf(value){
    if (/THPAY|ASKMEPAY/i.test(String(value||''))) return 'ASKMEPAY';
    const s=String(value||'').trim().toUpperCase();
    if(/(?:^|[^A-Z0-9])(?:ANT|ANYPAY)(?=$|[^A-Z0-9])/.test(s))return 'ANT';
    if(/AUTOPEER|\bATP\b/.test(s))return 'AT';
    if(/AZPAY|\bAZP?\b/.test(s))return 'AZ';
    if(/COREPAY|CPPAY|CP2|CPXM|\bCP\b/.test(s))return 'CP';
    if(/CYBERPLUS|CYNERPLUS|\bCBY\b|\bCY\b/.test(s))return 'CY';
    if(/MONOPAY|\bMNP\b/.test(s))return 'MNP';
    if(/MYPAY|\bM24\b|MYPAYS24/.test(s))return 'M';
    if(/LOCALPAY|LOCELPAY|\bLP\b/.test(s))return 'LP';
    return 'OTHER';
  }
  function providerOfRow(row){
    const direct=providerOf(row?.account);
    if(direct!=='OTHER')return direct;
    const pmRef=String(row?.pm?.reference||'').trim().toUpperCase();
    if(/(?:^|[-_])CP$/.test(pmRef))return 'CP';
    return 'OTHER';
  }
  function providerDisplayName(provider){
    if (provider === 'ASKMEPAY') return 'ASKMEPAY';
    return {AT:'AUTOPEER',CP:'COREPAY',CY:'CYBERPLUS',AZ:'AZPAY',LP:'LOCALPAY',M:'MYPAY',ANT:'ANYPAY',MNP:'MONOPAY'}[provider]||'';
  }
  function isCanonicalProviderLabel(value,provider){
    const canonical=providerDisplayName(provider).replace(/[^A-Z0-9]/g,'');
    return !!canonical&&String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'')===canonical;
  }
  function isSevenM(value){return ['7M','UFABET7M'].includes(String(value||'').toUpperCase());}
  function isSys123(value){return ['AT4','FR8','SK8'].includes(String(value||'').toUpperCase());}
  function sheetOf(row){const source=sourceSheetOf(row);if(source&&['deposit','withdraw'].includes(directionOf(row?.direction)))return source;let p=providerOfRow(row),d=directionOf(row?.direction);if(p==='LP'&&isSevenM(row?.company))p='LO';return p==='OTHER'||!['deposit','withdraw'].includes(d)?'OTHER':`${p} ${d==='deposit'?'ฝ':'ถ'}`;}
  function stamp(t){return t?.date?`${t.date} ${t.noTime?'(ไม่มีเวลา)':Number.isFinite(t.sec)&&t.sec>=0&&t.sec<86400?new Date(t.sec*1000).toISOString().slice(11,19):''}`.trim():'';}
  function chronologicalRows(rows,sourceTime=false){
    const key=value=>String(value||'').trim();
    const source=row=>row.pmSource||row.case?.customer_details?.source_rows?.stm;
    const physical=row=>{const s=source(row);return s?.fileId&&Number.isInteger(Number(s.row))&&Number(s.row)>0&&(s.noTime===true||row.lateBbl===true)&&isStatement(row)?s:null;};
    // A clockless BBL statement has a physical sequence, not a BO clock.
    // Sort within each statement file by source row; keep BO-only rows in
    // chronological order after that statement, without fabricating a pair.
    const bblScopes=new Set(rows.filter(row=>physical(row)&&((row.pm?.bank||row.case?.bank)==='BBL'||row.lateBbl)).map(row=>[row.company,row.account,directionOf(row.direction)].join('|')));
    return rows.map((row,index)=>({row,index})).sort((a,b)=>{
      const scope=row=>[row.company,row.account,directionOf(row.direction)].join('|');
      const aBbl=bblScopes.has(scope(a.row)),bBbl=bblScopes.has(scope(b.row));
      const aPm=key(a.row.pmTime),bPm=key(b.row.pmTime),aBo=key(sourceTime?a.row.boTransactionTime||a.row.boTime:a.row.boTime),bBo=key(sourceTime?b.row.boTransactionTime||b.row.boTime:b.row.boTime);
      const primaryKey=(row,isBbl,pm,bo)=>isBbl?`${row.pmDate||row.boDate||(pm||bo).slice(0,10)} (ไม่มีเวลา)`:pm||bo;
      const primary=primaryKey(a.row,aBbl,aPm,aBo).localeCompare(primaryKey(b.row,bBbl,bPm,bBo),'en',{numeric:true});
      if(primary)return primary;
      if(aBbl||bBbl){
        if(aBbl!==bBbl)return aBbl?-1:1;
        const group=scope(a.row).localeCompare(scope(b.row),'en',{numeric:true});if(group)return group;
        const x=physical(a.row),y=physical(b.row);
        if(x&&y){const file=String(x.fileName||x.fileId).localeCompare(String(y.fileName||y.fileId),'en',{numeric:true});return file||Number(x.row)-Number(y.row)||a.index-b.index;}
        if(!!x!==!!y)return x?-1:1;
      }
      const secondary=aBo.localeCompare(bBo,'en',{numeric:true});
      return secondary||a.index-b.index;
    }).map(item=>item.row);
  }
  function realRaw(value){const s=String(value||'').trim();return s&&!/^[—–-]|^ไม่พบรายการ|^รอข้อมูล|^ไม่มีข้อมูล/i.test(s)?s:'';}
  function sapanProviderId(value){const hit=String(value??'').match(/\b(?:sapan|spean)\s*[:：]?\s*([a-f0-9]{24})\b/i);return hit?hit[1].toLowerCase():'';}
  function bayStatementDisplay(description){
    const source=String(description||'').replace(/\s+/g,' ').trim();
    const bankAndName=source.match(/(?:รับโอนเงิน|โอนเงิน)\s+(BAAC|KBANK|KTB|SCB|BBL|GSB|TTB|BAY|KKP|UOB|CIMB|LHB|TISCO|GHB)\s+(.+?)(?=\s+บัญชี(?:ต้นทาง|ปลายทาง)\s*[:：]|\s+หมายเลขอ้างอิง\s*[:：]|$)/i);
    const masked=source.match(/บัญชี(?:ต้นทาง|ปลายทาง)\s*[:：]\s*([X×*]+[\d-]{4,})/i)?.[1]||'';
    const reference=source.match(/หมายเลขอ้างอิง\s*[:：]\s*([A-Z0-9-]+)/i)?.[1]||'';
    if(!bankAndName&&!masked&&!reference)return null;
    const account=masked.replace(/-/g,'');
    const digits=account.replace(/\D/g,'');
    return {account,tail:digits.length>=4?digits.slice(-4):'',bank:bankAndName?.[1]?.toUpperCase()||'',name:bankAndName?.[2]?.trim()||'',reference,description:source};
  }
  // Read only the presentation fields from BAY's split-line statement layout.
  // This is not used by the reconciliation engine or persisted to a run.
  function bayStatementDisplayRecords(pages){
    const records=[];
    let columns=null,current=null;
    const money=value=>{const text=String(value||'').trim();return /^[\d,]+\.\d{2}$/.test(text)?Number(text.replace(/,/g,'')):null;};
    const finish=()=>{if(!current)return;if(current.sec!=null&&current.amount!=null&&current.direction)records.push({...current,rowNo:records.length+1,description:current.parts.join(' ')});current=null;};
    for(const lines of pages||[]){
      for(const line of lines){
        const items=(line.items||[]).filter(item=>String(item.s||'').trim());
        const heading=items.find(item=>item.s.trim()==='คำอธิบายรายละเอียด');
        if(heading){
          const debit=items.find(item=>item.s.trim()==='ถอน'),credit=items.find(item=>item.s.trim()==='ฝาก'),balance=items.find(item=>item.s.trim()==='ยอดเงินในบัญชี'),code=items.find(item=>item.s.trim()==='รหัส'),channel=items.find(item=>item.s.trim()==='ช่องทาง');
          if(debit&&credit&&balance&&code&&channel)columns={debit:debit.x,credit:credit.x,balance:balance.x,code:code.x,description:heading.x,channel:channel.x};
          continue;
        }
        if(!columns)continue;
        const text=String(line.text||'').trim();
        if(/^(?:ถอนเงินรวม|ฝากเงินรวม)(?:\s|$)/.test(text)){finish();continue;}
        const date=text.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s|$)/);
        if(date){
          finish();
          const amounts=items.filter(item=>money(item.s)!=null);
          const movement=amounts.find(item=>item.x>columns.debit-40&&item.x<columns.balance-40);
          if(!movement)continue;
          current={date:`${date[3]}-${date[2]}-${date[1]}`,sec:null,amount:money(movement.s),direction:movement.x<columns.debit+10?'withdraw':'deposit',parts:[]};
        }
        if(!current)continue;
        const time=text.match(/^(?:\d{2}\/\d{2}\/\d{4}\s+)?(\d{2}):(\d{2}):(\d{2})(?:\s|$)/);
        if(time)current.sec=Number(time[1])*3600+Number(time[2])*60+Number(time[3]);
        const description=items.filter(item=>item.x>=columns.description-3&&item.x<columns.channel-3).map(item=>item.s.trim()).join(' ');
        if(description)current.parts.push(description);
      }
    }
    finish();
    return records;
  }
  async function hydrateBayStatementDisplay(data,files,readRows){
    data.bayDisplayBySource={};
    if(typeof readRows!=='function')return [];
    const evidence=[];
    for(const pair of data?.run?.summary?.match_evidence||[]){
      if(pair.stm?.fileId&&pair.stm.row!=null)evidence.push({source:pair.stm,amount:pair.stmAmount??pair.amount,direction:pair.direction});
    }
    for(const item of data?.cases||[]){
      const source=item.customer_details?.source_rows?.stm;
      if(source?.fileId&&source.row!=null)evidence.push({source,amount:item.bank_amount,direction:item.direction});
    }
    const byFile=new Map();
    for(const item of evidence){
      const id=item.source.fileId;
      if(!byFile.has(id))byFile.set(id,[]);
      byFile.get(id).push(item);
    }
    const errors=[];
    for(const file of files.filter(f=>f.kind==='stm_pdf'&&byFile.has(f.id)&&/(?:^|[_\s-])BAY(?:[_\s.-]|$)/i.test(f.file_name||''))){
      try{
        const parsed=await readRows(file,data.run.business_date);
        if(parsed?.bank!=='BAY'||!Array.isArray(parsed.records))throw new Error('ยืนยันไฟล์ BAY ต้นทางไม่ได้');
        const records=new Map(parsed.records.map(r=>[String(r.rowNo),r]));
        for(const item of byFile.get(file.id)){
          const record=records.get(String(item.source.row));
          if(!record||record.date!==item.source.date||cents(record.amount)!==cents(item.amount)
            ||directionOf(record.direction)!==directionOf(item.direction)
            ||item.source.sec!=null&&record.sec!==item.source.sec
              &&!(item.source.sec%60===0&&Math.floor(record.sec/60)===item.source.sec/60))continue;
          const display=bayStatementDisplay(record.description||record.desc);
          if(display)data.bayDisplayBySource[file.id+'|'+item.source.row]=display;
        }
      }catch(e){errors.push(file.file_name+': '+e.message);}
    }
    return errors;
  }
  async function hydrateBoOperators(data,files,readRows){
    const names={};
    data.xbInformation=[];
    data.borrowBo=[];
    data.sourceBo=[];
    if(typeof readRows!=='function')return;
    const company=data?.run?.company;
    // The accepted manual report records the actual parse result. Source-file
    // registry flags can lag behind it, so use that receipt for this exact BO.
    const parsedPrimaryBo=new Set((data?.primaryResult?.report?.source_files||[])
      .filter(item=>item?.parsed===true&&Number(item?.row_count)>0)
      .map(item=>item?.id).filter(Boolean));
    const needed=new Set([
      ...(data?.run?.summary?.match_evidence||[]).filter(p=>!p.customer?.bo?.performedBy).map(p=>p.bo?.fileId),
      ...(data?.cases||[]).filter(e=>!e.customer_details?.bo?.performedBy).map(e=>e.customer_details?.source_rows?.bo?.fileId)
    ].filter(Boolean));
    const errors=[];
    for(const file of files.filter(f=>f.kind==='bo_main'&&(f.parsed||parsedPrimaryBo.has(f.id))&&!f.parse_error&&f.company===company)){
      try{
        const result=await readRows(file,data.run.business_date);
        if(!Array.isArray(result))throw new Error('ข้อมูลต้นทางไม่ใช่รายการ BO');
        for(const r of result){
          if(INFORMATION_COMPANIES.includes(company)&&r.company===company&&(r.boDate||r.date)===data.run.business_date&&r.kind==='xb_information'){
            data.xbInformation.push({...r,sourceFile:file.file_name,sourceFileId:file.id});
            continue;
          }
          const account=r.boIdentityRaw||r.account||'';
          if(r.company===company&&(r.boDate||r.date)===data.run.business_date&&r.kind!=='bookkeeping'&&(!r.originalType||/^(ฝาก|ถอน|deposit|withdraw)$/i.test(r.originalType.trim()))&&account.trim()&&['deposit','withdraw'].includes(directionOf(r.direction))&&numeric(r.amount)!==null&&Number.isInteger(r.rowNo)&&r.rowNo>0){
            const sourceRow={company,account,direction:r.direction,systemAmount:r.amount,boDate:r.boDate||r.date,
              boTime:stamp({date:r.boDate||r.date,sec:r.boSec??r.sec}).slice(11),boRaw:r.raw||'',
              boSource:{fileId:file.id,row:r.rowNo,fileName:file.file_name},
              boTransactionTime:stamp({date:r.bankDate,sec:r.bankSec}),
              customerDetails:{bo:{reference:r.ref,user:r.memberCode,account:r.custAccount,bank:account,note:r.note,performedBy:r.performedBy||r.username,origin:r.origin||''}},
              detail:'BO ต้นทาง · ยังไม่มีหลักฐานคู่ STM/PM ที่บันทึกไว้ · รอตรวจหลักฐาน'};
            data.sourceBo.push(sourceRow);if(sourceSheetOf(sourceRow))data.borrowBo.push(sourceRow);
          }
          const name=String(r.performedBy||r.username||'').trim();
          if(r.company===company&&Number.isInteger(r.rowNo)&&r.rowNo>0&&name&&!/^(—|–|-|ไม่ระบุ)$/.test(name))names[`${file.id}|${r.rowNo}`]=name;
        }
      }catch(e){errors.push(`${file.file_name}: ${e.message}`);}
    }
    data.boOperators=names;
    return errors;
  }
  function normalizedBo(bo,raw='',sourceOperator=''){
    const source=bo&&typeof bo==='object'?bo:{};
    const providerReference=String(source.providerReference||'').trim().toLowerCase()||sapanProviderId(source.note)||sapanProviderId(raw);
    const performedBy=source.performedBy||sourceOperator||'';
    return {...source,performedBy,...(providerReference?{providerReference,note:providerReference}:{})};
  }
  function boHeadingFromRaw(raw,company){
    if(!XB_COMPANIES.includes(company))return '';
    const cells=String(raw||'').split(/\s*\|\s*/);
    // XB BO transaction export: id | time | type | operation | user |
    // bank/account heading | amount. Require that layout before using it.
    if(cells.length<8||!/^\d+$/.test(cells[0])||!/^\d{4}-\d\d-\d\d\s+\d\d:\d\d/.test(cells[1])
      ||!/^(?:ฝาก|ถอน)$/.test(cells[2])||!Number.isFinite(Number(String(cells[6]).replace(/,/g,''))))return '';
    return cells[5]&&cells[5]!=='-'?cells[5]:'';
  }
  function uniqueProviderId(value){
    const ids=[...new Set(String(value??'').toLowerCase().match(/\b[a-f0-9]{24}\b/g)||[])];
    return ids.length===1?ids[0]:'';
  }
  function normalizedPm(pm,raw='',fallbackProviderReference=''){
    const source=pm&&typeof pm==='object'?pm:{};
    const providerReference=String(source.providerReference||'').trim().toLowerCase()||uniqueProviderId(raw)||String(fallbackProviderReference||'').trim().toLowerCase();
    if(!providerReference)return source;
    const firstCell=String(raw||'').split(/\s*\|\s*/)[0]?.trim()||'';
    const sourceId=source.sourceId||source.transactionReference||(/^P2C-/i.test(firstCell)?firstCell:'');
    return {...source,providerReference,...(sourceId?{sourceId}:{} )};
  }

  function rowsOf(data,fallbackCompany=''){
    const pairs=Array.isArray(data?.run?.summary?.match_evidence)?data.run.summary.match_evidence:[];
    const rawCases=Array.isArray(data?.cases)?data.cases:[];
    // Logical report rows are not real cases and must not gain closure actions.
    if(data?.primaryResult)rawCases.forEach(e=>{e.code=e.code||e.primaryRowKey;});
    const cases=(auditPolicy&&!data?.primaryResult?auditPolicy.filter(rawCases,pairs):rawCases).filter(e=>!(
      e.status==='closed' && e.auto_closed===true
      && e.closure_rule==='scb-overlap-duplicate-source-verified'
      && e.resolved_by==='system:scb-overlap-repair'
    )).map(e=>({...e,code:displayedCaseCode(e,fallbackCompany,data?.run?.business_date)}));
    // Verified duplicate alerts are retained in case history/Audit Log, not
    // rendered as additional financial transactions in sheets and exports.
    const pairRows=pairs.map((p,index)=>{const bo=normalizedBo(p.customer?.bo,'',data.boOperators?.[`${p.bo?.fileId}|${p.bo?.row}`]),company=p.company||fallbackCompany,account=p.account||'ไม่ระบุ PM',boAccountLabel=COMPANIES.includes(company)?String(bo.bank||'').trim():'';return {key:`pair-${index}`,isPair:true,kind:'matched',company,account,...(boAccountLabel?{boAccountLabel}:{}),direction:directionOf(p.direction),bo,pm:normalizedPm(p.customer?.stm,p.stm?.raw,bo.providerReference),boAmount:p.boAmount??p.amount,pmAmount:p.stmAmount??p.amount,boTime:stamp(p.bo),pmTime:stamp(p.stm),boDate:p.bo?.date||'',pmDate:p.stm?.date||'',crossDay:!!p.crossDay||!!(p.bo?.date&&p.stm?.date&&p.bo.date!==p.stm.date),reason:p.method||'ผลจับคู่ที่บันทึกไว้',ambPolicy:p.ambPolicy,ambOrderId:p.ambOrderId,catpayTimeToleranceSec:p.catpayTimeToleranceSec,boSource:p.bo,pmSource:p.stm,code:`คู่ ${index+1}`,exType:''};});
    const caseRows=cases.map(e=>{const bo=normalizedBo(e.customer_details?.bo,e.bo_raw,data.boOperators?.[`${e.customer_details?.source_rows?.bo?.fileId}|${e.customer_details?.source_rows?.bo?.row}`]),company=e.company||fallbackCompany,account=e.account||'ไม่ระบุ PM',boAccountLabel=COMPANIES.includes(company)?String(bo.bank||'').trim():'';return {key:e.id||e.primaryRowKey,isPair:false,kind:e.status==='closed'?'closed':e.status==='pending_next_day'?'pending_next_day':'review',company,account,...(boAccountLabel?{boAccountLabel}:{}),direction:directionOf(e.direction),bo,pm:normalizedPm(e.customer_details?.stm,e.stm_raw,bo.providerReference),boAmount:e.system_amount,pmAmount:e.bank_amount,boTime:[e.bo_date,e.bo_time].filter(Boolean).join(' '),pmTime:[e.stm_date,e.stm_time].filter(Boolean).join(' '),boDate:e.bo_date||'',pmDate:e.stm_date||'',crossDay:e.ex_type==='cross_day'||!!(e.bo_date&&e.stm_date&&e.bo_date!==e.stm_date),reason:e.resolution_note||e.detail||e.type_name||e.ex_type||'',boRaw:e.bo_raw||'',pmRaw:e.stm_raw||'',code:displayedCaseCode(e,fallbackCompany,data?.run?.business_date),exType:e.ex_type||'',case:e};});
    // A closed BBL carry-over is history of an existing matched transaction,
    // not another BO row. Link only a unique, fully identified saved pair.
    const linkedPairs=new Set(),remainingCases=[];
    for(const row of caseRows){
      if(row.case?.customer_details?.waiting_source&&row.kind!=='closed'){row.waiting=true;row.boAccountLabel=row.case.customer_details.bo_account_label||row.account;}
      const e=row.case,ref=String(row.bo.reference||'').trim(),user=String(row.bo.user||'').trim();
      // Rules' BO-only cross-day notice and Engine's unmatched BO can describe
      // the exact same physical record. The Rules amount is NOT STM evidence.
      // Fold only a source-less Rules notice onto one uniquely identified BO
      // row with identical full raw text; never infer identity from an amount.
      const sources=e.customer_details?.source_rows;
      const raw=String(e.bo_raw||'').trim();
      const isRulesNotice=e.ex_type==='cross_day'&&['open','pending_next_day'].includes(e.status)
        &&sources&&sources.bo===null&&sources.stm===null
        &&String(e.stm_raw||'').trim()==='— ตรวจจากรายงานหลังบ้าน ไม่ต้องใช้ statement —'
        &&raw.length>=40&&raw.split('|').length>=5
        &&cents(row.boAmount)>0&&cents(row.boAmount)===cents(row.pmAmount);
      const noticeHits=isRulesNotice?caseRows.filter(target=>{
        const original=target.case,source=original.customer_details?.source_rows?.bo;
        return target!==row&&target.exType==='cross_day'&&['open','pending_next_day'].includes(original.status)
          &&target.company===row.company&&target.account===row.account&&target.direction===row.direction
          &&original.business_date===e.business_date&&cents(target.boAmount)===cents(row.boAmount)
          &&cents(target.pmAmount)===null&&original.customer_details?.source_rows?.stm==null
          &&source&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(source.fileId||'')
          &&source.row!=null&&/^\d+$/.test(String(source.row))
          &&String(original.bo_raw||'').trim()===raw;
      }):[];
      if(noticeHits.length===1){
        const target=noticeHits[0];
        (target.relatedCrossDayWarnings ||= []).push(e);
        target.reason=[target.reason,`คำเตือนข้ามวันประกอบรายการเดิม ${row.code}: ${row.reason}`].filter(Boolean).join(' · ');
        continue;
      }
      // A saved BO-waiting case can outlive its successful reconciliation.
      // Keep that case visible on the unique saved bank pair, not as another
      // financial row. Exact BO identity is required; equal amounts are not.
      const waitingHits=isSys123(row.company)&&isStatement(row)
        &&e.customer_details?.waiting_source&&ref&&user&&row.boDate&&row.boTime
        ?pairRows.filter(p=>p.company===row.company&&p.account===row.account
          &&p.direction===row.direction&&p.boDate===row.boDate&&p.boTime===row.boTime
          &&cents(p.boAmount)===cents(row.boAmount)
          &&String(p.bo.reference||'').trim()===ref&&String(p.bo.user||'').trim()===user
          &&p.pmSource?.fileId&&p.pmSource?.row!==null&&p.pmSource?.row!==undefined):[];
      if(waitingHits.length===1){
        const pair=waitingHits[0];
        (pair.relatedWaitingCases ||= []).push(e);
        if(!pair.case||pair.case.status==='closed'&&e.status!=='closed'){
          pair.case=e;pair.code=row.code;pair.kind=row.kind;
        }
        pair.reason=[pair.reason,`เคสประวัติ ${row.code}: ${e.status} · BO รายการเดียวกับคู่ที่บันทึกแล้ว`].filter(Boolean).join(' · ');
        continue;
      }
      const closedCrossDay=e.status==='closed'&&e.auto_closed===true&&e.ex_type==='cross_day'
        &&e.closure_rule==='reserved-unique-bo-identity-match'
        &&e.closing_run_id===data?.run?.id&&ref&&user;
      const crossDayHits=closedCrossDay?pairRows.filter(p=>p.company===row.company
        &&p.account===row.account&&p.direction===row.direction
        &&cents(p.boAmount)===cents(row.boAmount)
        &&String(p.bo.reference||'').trim()===ref&&String(p.bo.user||'').trim()===user
        &&(p.boSource?.boDate||p.boDate)===(e.bo_date||e.business_date)
        &&p.pmSource?.fileId&&p.pmSource?.row!==null&&p.pmSource?.row!==undefined):[];
      if(crossDayHits.length===1&&!linkedPairs.has(crossDayHits[0])){
        const pair=crossDayHits[0];linkedPairs.add(pair);
        pair.case=e;pair.code=row.code;pair.kind='closed';pair.exType='cross_day';
        pair.reason=[pair.reason,'ปิดเคสข้ามวันโดยระบบ',e.resolution_note].filter(Boolean).join(' · ');
        continue;
      }
      // A manual-review case describes an already matched pair, not a third
      // transaction. Merge only the uniquely identified pair, retaining the
      // open case and evidence requirement; never hide the excess BO row.
      const manualHits=e.ex_type==='manual_review'&&ref&&user&&row.boDate&&row.boTime&&row.pmDate&&row.pmTime
        ? pairRows.filter(p=>p.company===row.company&&p.account===row.account&&p.direction===row.direction
          &&p.boTime===row.boTime&&p.pmTime===row.pmTime
          &&cents(p.boAmount)===cents(row.boAmount)&&cents(p.pmAmount)===cents(row.pmAmount)
          &&String(p.bo.reference||'').trim()===ref&&String(p.bo.user||'').trim()===user)
        : [];
      if(manualHits.length===1&&!linkedPairs.has(manualHits[0])){
        const pair=manualHits[0];linkedPairs.add(pair);
        pair.case=e;pair.code=row.code;pair.exType='manual_review';pair.kind=row.kind;
        pair.reason=row.reason;pair.boRaw=row.boRaw;pair.pmRaw=row.pmRaw;
        continue;
      }
      const hits=e.status==='closed'&&e.closure_rule==='bbl-continuity-exact-bo-evidence'&&ref&&user&&row.boDate&&row.boTime
        ? pairRows.filter(p=>p.company===row.company&&p.account===row.account&&p.direction===row.direction&&p.boDate===row.boDate&&p.boTime===row.boTime&&cents(p.boAmount)===cents(row.boAmount)&&String(p.bo.reference||'').trim()===ref&&String(p.bo.user||'').trim()===user&&p.pmSource?.fileId&&p.pmSource?.row!==null&&p.pmSource?.row!==undefined)
        : [];
      if(hits.length!==1||linkedPairs.has(hits[0])){remainingCases.push(row);continue;}
      const pair=hits[0];linkedPairs.add(pair);
      pair.case=e;pair.code=row.code;pair.kind='closed';
      pair.reason=[pair.reason,'หลักฐานปิดเคสย้อนหลัง',e.resolution_note,`STM ไฟล์ ${pair.pmSource.fileId} · แถว ${pair.pmSource.row}`].filter(Boolean).join(' · ');
      if(pair.pmSource.noTime)pair.pmTime=`${pair.pmDate} (ไม่มีเวลา)`;
    }
    // Waiting history may also describe the same unresolved bank BO as a
    // cross-day case. Keep one financial row and both case records, without
    // inventing a match or changing the saved waiting/cross-day totals.
    const foldedWaiting=new Set();
    for(const row of remainingCases){
      const ref=String(row.bo.reference||'').trim(),user=String(row.bo.user||'').trim();
      if(!isSys123(row.company)||!isStatement(row)||!row.waiting||!ref||!user||!row.boDate||!row.boTime)continue;
      const hits=remainingCases.filter(p=>p!==row&&!p.case?.customer_details?.waiting_source
        &&p.crossDay&&p.company===row.company&&p.account===row.account&&p.direction===row.direction
        &&p.boDate===row.boDate&&p.boTime===row.boTime&&cents(p.boAmount)===cents(row.boAmount)
        &&String(p.bo.reference||'').trim()===ref&&String(p.bo.user||'').trim()===user);
      if(hits.length!==1)continue;
      const target=hits[0];
      (target.relatedWaitingCases ||= []).push(row.case);
      target.waiting=true;
      target.reason=[target.reason,`เคสประวัติ ${row.code}: ${row.case.status} · ${row.reason}`].filter(Boolean).join(' · ');
      foldedWaiting.add(row);
    }
    const financialRows=[...pairRows,...remainingCases.filter(row=>!foldedWaiting.has(row))];
    const foldedAlerts=new Set();
    financialRows.filter(row=>row.exType==='duplicate'&&row.case?.status!=='closed').forEach(alert=>{
      // Legacy Rules alerts hold both BO UUIDs in raw text. Link only when
      // BOTH UUIDs independently resolve to one real transaction each within
      // this company/account/direction. Never fold by equal amounts or time.
      const refs=[...new Set(String(alert.boRaw||'').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)||[])];
      if(refs.length!==2)return;
      const hits=refs.map(ref=>financialRows.filter(row=>row!==alert&&row.exType!=='duplicate'
        &&row.company===alert.company&&row.account===alert.account&&row.direction===alert.direction
        &&String(row.bo?.reference||'').toLowerCase()===ref.toLowerCase()
        &&cents(row.boAmount)===cents(alert.boAmount)));
      if(hits.some(rows=>rows.length!==1)||hits[0][0]===hits[1][0])return;
      const target=hits[1][0];
      (target.relatedAlerts ||= []).push(alert.case);
      target.reason=[target.reason,'สงสัยเติมซ้ำ — ต้องตรวจ STM ไม่ใช่ความเสียหายที่ยืนยันแล้ว',`คำเตือน ${alert.code}`].filter(Boolean).join(' · ');
      foldedAlerts.add(alert);
    });
    const visibleRows=financialRows.filter(row=>!foldedAlerts.has(row));
    const borrowSources=new Map((data.sourceBo||data.borrowBo||[]).map(e=>[`${e.boSource.fileId}|${e.boSource.row}`,e]));
    for(const row of visibleRows){
      const source=row.boSource||row.case?.customer_details?.source_rows?.bo;
      const original=borrowSources.get(`${source?.fileId}|${source?.row}`);
      if(original&&row.company===original.company&&directionOf(row.direction)===directionOf(original.direction)&&cents(row.boAmount)===cents(original.systemAmount)){
        row.boAccountLabel=original.account;if(sourceSheetOf(original))row.account=original.account;row.boSource={...source,fileName:original.boSource.fileName};
        row.boTransactionTime=original.boTransactionTime||'';
        if(isBorrowAccount(original.account,row.company)){
          row.boRaw=row.boRaw||original.boRaw;
        }
      }
    }
    const representedBo=new Set(visibleRows.map(row=>sideKey(row,'bo')).filter(Boolean));
    const sourceIdentity=row=>{
      const source=row.boSource||row.case?.customer_details?.source_rows?.bo;
      return source?.fileId&&source.row!==null&&source.row!==undefined
        ?`${row.company}|${row.direction}|${source.fileId}|${source.row}`:'';
    };
    const representedSources=new Set(visibleRows.map(sourceIdentity).filter(Boolean));
    const snapshot=data?.run?.boWaitingSnapshot;
    const waitingBo=snapshot?.company===fallbackCompany&&snapshot?.business_date===data?.run?.business_date&&Array.isArray(snapshot.waiting_bo)
      ?snapshot.waiting_bo:Array.isArray(data?.run?.summary?.waiting_bo)?data.run.summary.waiting_bo:[];
    const allWaitingBo=[...waitingBo,...(data.sourceBo||data.borrowBo||[])];
    const exactBoRaw=value=>String(value||'').trim().replace(/\s+/g,' ');
    for(const [index,e] of allWaitingBo.entries()){
      if(e.company&&fallbackCompany&&e.company!==fallbackCompany)continue;
      const boSource=e.boSource||e.customerDetails?.source_rows?.bo;
      const row={key:`waiting-bo-${index}`,isPair:false,kind:'waiting_source',waiting:true,
        company:e.company||fallbackCompany,account:e.account||'ไม่ระบุ PM',direction:directionOf(e.direction),
        bo:normalizedBo(e.customerDetails?.bo,e.boRaw,data.boOperators?.[`${boSource?.fileId}|${boSource?.row}`]),pm:{},
        boAmount:e.systemAmount,pmAmount:null,boDate:e.boDate||e.date||'',pmDate:'',
        boTime:[e.boDate||e.date,e.boTime||e.time].filter(Boolean).join(' '),pmTime:'',
        boSource,pmSource:null,boRaw:e.boRaw||'',pmRaw:'',crossDay:false,boTransactionTime:e.boTransactionTime||'',
        code:'ยังไม่สร้างเคส',exType:'waiting_source',reason:e.detail||'อ่าน BO แล้ว · ยังไม่มี STM/PM'};
      const rawHeading=boHeadingFromRaw(e.boRaw,row.company);
      if(rawHeading)row.boAccountLabel=rawHeading;
      // Waiting snapshots carry canonical account IDs. Restore a borrowed
      // account's BO label only from the exact source row, never by amount.
      const original=borrowSources.get(`${boSource?.fileId}|${boSource?.row}`);
      if(original&&row.company===original.company
        &&row.direction===directionOf(original.direction)
        &&cents(row.boAmount)===cents(original.systemAmount)
        &&isBorrowAccount(original.account,row.company)){
        row.account=original.account;row.boAccountLabel=original.account;
        row.boSource={...boSource,fileName:original.boSource.fileName};
        row.boTransactionTime=original.boTransactionTime||row.boTransactionTime;
      }
      const key=sideKey(row,'bo');
      const source=sourceIdentity(row);
      if(key&&!representedBo.has(key)&&(!source||!representedSources.has(source))){
        let history=(data.waitingHistory||[]).filter(h=>{
          const s=h.customer_details?.source_rows?.bo;
          return h.company===row.company&&h.business_date===row.boDate
            &&directionOf(h.direction)===row.direction&&cents(h.system_amount)===cents(row.boAmount)
            &&s?.fileId===boSource?.fileId&&s?.row===boSource?.row;
        });
        // Older case materialization may use a different row index for the
        // same BO file. Fall back only to a unique full source row, never to
        // amount/time alone; repeated identical BO rows remain unlinked.
        if(history.length!==1&&boSource?.fileId&&exactBoRaw(row.boRaw).length>=40){
          const raw=exactBoRaw(row.boRaw);
          const physicalRows=new Set(allWaitingBo.filter(candidate=>candidate.company===row.company
            &&candidate.boSource?.fileId===boSource.fileId
            &&exactBoRaw(candidate.boRaw)===raw)
            .map(candidate=>`${candidate.boSource?.fileId}|${candidate.boSource?.row}`));
          if(physicalRows.size===1)history=(data.waitingHistory||[]).filter(h=>{
            const s=h.customer_details?.source_rows?.bo;
            return h.company===row.company&&h.business_date===row.boDate
              &&directionOf(h.direction)===row.direction&&cents(h.system_amount)===cents(row.boAmount)
              &&s?.fileId===boSource.fileId&&exactBoRaw(h.bo_raw)===raw;
          });
        }
        if(history.length===1){
          row.case=history[0];row.key=history[0].id;row.code=displayedCaseCode(history[0],row.company,row.boDate);
          row.kind=history[0].status==='closed'?'closed':'review';
          row.reason=[row.reason,`${history[0].customer_details?.manual_primary_id===data?.primaryResult?.id?'เคสชุดใหม่':'เคสประวัติ'} ${row.code}: ${history[0].status}`,history[0].resolution_note].filter(Boolean).join(' · ');
        }
        visibleRows.push(row);representedBo.add(key);if(source)representedSources.add(source);
      }
    }
    // Old runs may still contain activity-credit cases. Keep their stored
    // history untouched, but route verified informational BO rows out of
    // financial summaries/exports. UNKNOWN alone is never proof of activity.
    const informationSources=new Set((data.xbInformation||[])
      .filter(r=>r.company===fallbackCompany&&r.kind==='xb_information')
      .map(r=>`${r.sourceFileId}|${r.rowNo}`));
    for(const row of visibleRows){
      const source=row.pmSource||row.case?.customer_details?.source_rows?.stm;
      const display=data.bayDisplayBySource?.[source?.fileId+'|'+source?.row];
      if(!display)continue;
      row.pmDisplay={...row.pm};
      for(const key of ['account','tail','bank','name','reference'])if(!String(row.pmDisplay[key]||'').trim())row.pmDisplay[key]=display[key]||'';
      row.pmDisplayRaw=row.pmRaw||display.description;
    }
    return (lateBblDisplay?.project(data,visibleRows,fallbackCompany)||visibleRows).filter(row=>{
      // SK8 commission-request users are not company deposit/withdrawal
      // accounts. Preserve their stored audit history outside these sheets.
      if(row.company==='SK8'&&!['deposit','withdraw'].includes(directionOf(row.direction)))return false;
      if(!XB_COMPANIES.includes(row.company)||row.isPair||hasSide(row,'pm')
        ||directionOf(row.direction)!=='deposit'
        ||!/^(?:UNKNOWN|[-–—]?)$/i.test(String(row.boAccountLabel||row.account||'').trim()))return true;
      const source=row.boSource||row.case?.customer_details?.source_rows?.bo;
      return !informationSources.has(`${source?.fileId}|${source?.row}`)
        && !isExcludedAccountSheetRow({...row,account:'UNKNOWN',boAccountLabel:'UNKNOWN'});
    });
  }
  function sys123AccountGroup(row){
    if(!isSys123(row.company))return null;
    const original=String(row.boAccountLabel||row.account||'ไม่ระบุบัญชี').trim();
    const provider=providerOf(original)!=='OTHER'?providerOf(original):providerOfRow(row);
    const providerName=providerDisplayName(provider);
    const number=original.match(/^(\d{6,})\s*(?::.*)?$/)?.[1]||String(row.account||'').match(/^\d{6,}$/)?.[0];
    if(!providerName&&!number&&!hasSide(row,'bo'))return null;
    // FR8 retains its agreed Manual account label. Normal AT4/SK8 banks
    // use their own account number, not an inferred Manual channel.
    const manual=number&&(row.company==='FR8'||MANUAL_ACCOUNTS[row.company]?.includes(number));
    // Headings must follow the exact BO label. Canonical provider-only values
    // remain the fallback for old rows that did not preserve the BO heading.
    const exactProviderLabel=providerName&&!isCanonicalProviderLabel(original,provider)?original:'';
    const base=exactProviderLabel||providerName|| (number?`${number}${manual?' : Manual':''}`:original);
    const direction=directionOf(row.direction);
    return {key:`bo-account:${base}${direction?':'+direction:''}`,account:base,label:direction?`${base} ${thaiDirection({...row,direction})}`:base,direction,rows:[]};
  }
  function sevenMTmnGroup(row,rows){
    if(!isSevenM(row.company)||sourceSheetOf(row))return null;
    const label=String(row.boAccountLabel||row.account||'').trim();
    const account=String(row.account||'').replace(/\D/g,'');
    const meta=registryCatalog?.ACCOUNTS?.find(a=>a.subco==='7M'&&a.bank==='TMN'&&String(a.account)===account);
    if(!meta&&!/\bTMN\b/i.test(label))return null;
    const identity=meta?.account||label.match(/\d{10}/)?.[0]||account;
    if(!identity)return null;
    const named=rows.find(r=>r.company===row.company&&String(r.account).replace(/\D/g,'')===identity&&/\bTMN\b/i.test(String(r.boAccountLabel||'')));
    const original=String(named?.boAccountLabel||(/\bTMN\b/i.test(label)?label:`TMN ${shortHolder(meta?.name)} ${identity}`));
    const base=original.replace(/ฝาก|ถอน/g,'').replace(/[·]+/g,' ').replace(/\s+/g,' ').trim();
    const direction=accountDisplayDirection(row);
    const sourceLabel=[label,original].find(value=>new RegExp(direction==='withdraw'?'ถอน':'ฝาก').test(value));
    return {key:`bo-account:bank:${identity}:${direction}`,account:base,label:sourceLabel||`${direction==='withdraw'?'ถอน':'ฝาก'} ${base}`,direction,rows:[]};
  }
  function bankDisplayLabel(row,label){
    // Display only. Bind a full account number to this company's unique bank
    // registration; never infer holders from an amount, customer or suffix.
    if(row.company!=='MC8'||!/^\d{6,}$/.test(String(label).trim())||sourceSheetOf(row))return label;
    const company=isSevenM(row.company)?'7M':row.company;
    const hits=(registryCatalog?.ACCOUNTS||[]).filter(a=>a.subco===company&&a.source==='bank'&&String(a.account).replace(/\D/g,'')===String(label).trim()&&a.bank&&a.name);
    const names=[...new Set(hits.map(a=>`${a.bank}|${a.name}`))];
    if(names.length!==1)return label;
    const meta=hits[0],bank=meta.bank==='KBANK'?'KB':meta.bank;
    return `${bank} ${shortHolder(meta.name)} ${String(label).trim()}`;
  }
  function boAccountGroups(rows){
    const groups=new Map();
    for(const row of rows){
      if(!hasSide(row,'bo'))continue;
      const systemGroup=sys123AccountGroup(row)||sevenMTmnGroup(row,rows);
      if(systemGroup){if(!groups.has(systemGroup.key))groups.set(systemGroup.key,systemGroup);groups.get(systemGroup.key).rows.push(row);continue;}
      const account=String(row.boAccountLabel||row.account||'ไม่ระบุบัญชี').trim();
      const provider=providerOfRow(row),source=sourceSheetOf(row);
      if(isSevenM(row.company)&&!source&&provider!=='OTHER'){
        const direction=accountDisplayDirection(row);
        const label=/ฝาก|ถอน/.test(account)?account:`${account} · ${direction==='withdraw'?'ถอน':'ฝาก'}`;
        const key=`bo-account:${account}:${direction}`;
        if(!groups.has(key))groups.set(key,{key,account,label,direction,rows:[]});
        groups.get(key).rows.push(row);
        continue;
      }
      const bank=!source&&provider==='OTHER'&&(isStatement(row)||/\b(?:SCB|BBL|KBANK|KTB|TTB|BAY|TMN)\b/i.test(account));
      const tmn=/\bTMN\b/i.test(account)||String(registryCatalog?.byAccount?.(String(row.account).replace(/\D/g,''))?.bank||row.bank||row.pm?.bank||'').toUpperCase()==='TMN';
      const split=!combinedBorrow(row)&&(!bank||isSys123(row.company)||row.company==='3NF'||(isSevenM(row.company)&&tmn));
      const direction=split?directionOf(row.direction):'';
      const identity=bank?(String(row.account).replace(/\D/g,'')||account.replace(/ฝาก|ถอน/g,'').trim()):account;
      const key=`bo-account:${bank?'bank:'+identity:account}${split?':'+direction:''}`;
      const base=bank&&!split?account.replace(/ฝาก|ถอน/g,'').replace(/\s+/g,' ').trim():account;
      const displayBase=bankDisplayLabel(row,base);
      const label=split&&!new RegExp(direction==='deposit'?'ฝาก':'ถอน').test(displayBase)?`${displayBase} · ${thaiDirection({...row,direction})}`:displayBase;
      if(!groups.has(key))groups.set(key,{key,account,label,direction,bank,rows:[]});
      groups.get(key).rows.push(row);
    }
    for(const group of groups.values()){
      if(!group.bank||!group.rows.some(row=>isSevenM(row.company)))continue;
      const directions=[...new Set(group.rows.map(row=>directionOf(row.direction)).filter(Boolean))];
      if(directions.length!==1)continue;
      const sourceLabel=group.rows.map(row=>String(row.boAccountLabel||'').trim())
        .find(label=>new RegExp(directions[0]==='withdraw'?'ถอน':'ฝาก').test(label));
      if(sourceLabel)group.label=sourceLabel;
    }
    return [...groups.values()].sort((a,b)=>a.account.localeCompare(b.account,'th'));
  }
  // Presentation only: partition saved rows, never create or change a match.
  function accountReviewGroups(rows){
    // Placeholder deposits are excluded from account sheets only. Keep
    // source rows and the saved reconciliation totals intact for traceability.
    rows=rows.filter(row=>!isExcludedAccountSheetRow(row));
    let groups=boAccountGroups(rows);
    // Account pages are owned by the exact BO account label. Older saved
    // cases may carry only the canonical provider (AUTOPEER/COREPAY/MYPAY),
    // even though another BO row in the same result has the real BO label.
    // Merge that legacy provider-only BO group only when provider + direction
    // resolves to one exact BO page; keep ambiguous accounts separate.
    if(rows.length&&COMPANIES.includes(rows[0].company)){
      const groupProvider=group=>{
        const row=group.rows.find(item=>providerOfRow(item)!=='OTHER');
        return row?providerOfRow(row):'OTHER';
      };
      const anchors=groups.filter(group=>{
        const provider=groupProvider(group);
        return provider!=='OTHER'&&group.rows.some(row=>{
          // Hydrated BO source rows keep the exact heading in `account` even
          // when an older saved result has no `boAccountLabel` field.
          const label=String(row.boAccountLabel||row.account||'').trim();
          return label&&providerOf(label)===provider&&!isCanonicalProviderLabel(label,provider);
        });
      });
      const removed=new Set();
      for(const group of groups){
        const provider=groupProvider(group),direction=directionOf(group.direction||group.rows[0]?.direction);
        if(provider==='OTHER'||!isCanonicalProviderLabel(group.account,provider))continue;
        const targets=anchors.filter(anchor=>groupProvider(anchor)===provider&&directionOf(anchor.direction||anchor.rows[0]?.direction)===direction);
        if(targets.length!==1||targets[0]===group)continue;
        targets[0].rows.push(...group.rows);
        removed.add(group);
      }
      groups=groups.filter(group=>!removed.has(group));
    }
    const assigned=new Set(groups.flatMap(group=>group.rows));
    for(const row of rows){
      if(assigned.has(row))continue;
      let candidates=groups.filter(group=>group.rows.some(bo=>bo.direction===row.direction&&bo.account===row.account));
      if(!candidates.length&&!isStatement(row)&&providerOfRow(row)!=='OTHER')candidates=groups.filter(group=>group.rows.some(bo=>bo.direction===row.direction&&!isStatement(bo)&&providerOfRow(bo)===providerOfRow(row)));
      if(candidates.length===1){candidates[0].rows.push(row);assigned.add(row);continue;}
      // Only create a fallback account group after trying the exact BO pages.
      // Otherwise a PM-only 123/7M row recreates the canonical provider page
      // that was just folded into its sole BO heading above.
      const systemGroup=sys123AccountGroup(row)||sevenMTmnGroup(row,rows);
      if(systemGroup){let group=groups.find(g=>g.key===systemGroup.key);if(!group){group=systemGroup;groups.push(group);}group.rows.push(row);assigned.add(row);}
    }
    const remaining=new Map();
    for(const row of rows){
      if(assigned.has(row))continue;
      const key=`unassigned-pm:${row.account}:${row.direction}`;
      // This registered 3XB account keeps its display name even for a PM-only
      // withdrawal. Keep the orphan identity and missing-BO warning intact.
      const celoxWithdrawal=row.company==='3XB'&&String(row.account||'').trim().toUpperCase()==='CELOX'&&directionOf(row.direction)==='withdraw';
      if(!remaining.has(key))remaining.set(key,{key,account:row.account,
        label:celoxWithdrawal?'พร้อมเพย์-CLX(celox)(P2P) · ถอน':`STM/PM ไม่มี BO · ${row.account} · ${thaiDirection(row)}`,
        ...(celoxWithdrawal?{direction:'withdraw',labelHint:'STM/PM รอ BO'}:{}),rows:[]});
      remaining.get(key).rows.push(row);
    }
    const result=[...groups,...remaining.values()];
    const celoxPending=result.find(group=>group.labelHint&&group.account==='CELOX'&&group.direction==='withdraw');
    const celoxDeposit=groups.find(group=>group.rows.some(row=>row.company==='3XB'&&row.account==='CELOX'&&directionOf(row.direction)==='deposit'));
    if(celoxPending&&celoxDeposit){
      result.splice(result.indexOf(celoxPending),1);
      result.splice(result.indexOf(celoxDeposit),0,celoxPending);
    }
    return rows.length&&isSys123(rows[0].company)?result.sort((a,b)=>a.account.localeCompare(b.account,'th')||((a.direction==='withdraw'?0:1)-(b.direction==='withdraw'?0:1))):result;
  }
  function isExcludedAccountSheetRow(row){
    const raw=String(row.boRaw||'').split('|').map(value=>value.trim());
    // Some XB exports omit the optional BO reference column and start at time.
    const typeIndex=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(raw[0]||'')?1:2;
    const activity=XB_COMPANIES.includes(row.company)
      && /^(?:UNKNOWN|[-–—]?)$/i.test(String(row.boAccountLabel||row.account||'').trim())
      && /^(?:โบนัส|bonus|กิจกรรม)$/i.test(raw[typeIndex]||'')
      && /^(?:โบนัส|bonus|กิจกรรม)$/i.test(raw[typeIndex+1]||'');
    if(activity&&directionOf(row.direction)==='deposit'&&hasSide(row,'bo')&&!hasSide(row,'pm'))return true;
    return COMPANIES.includes(row.company)&&directionOf(row.direction)==='deposit'
      &&/^[-—–]$/.test(String(row.boAccountLabel||row.account||'').trim())
      &&hasSide(row,'bo')&&row.pmSource==null&&row.pmAmount==null&&!hasSide(row,'pm');
  }
  const ACCOUNT_HEADERS=Object.freeze(['STM/PM · วัน / เวลา','STM/PM · ยอด','STM/PM · User','STM/PM · บัญชีลูกค้า','STM/PM · อ้างอิง','BO · วัน / เวลา','BO · ยอด','BO · User','BO · บัญชีลูกค้า','BO · อ้างอิง','บัญชีบริษัท / Provider','เหตุผลระบบ','หมายเหตุ Audit','สถานะ Audit']);
  function boOnlyTemplate(name){return {name,boOnly:true,headers:['รหัส','เวลา','ประเภท','BO ฝาก','BO ถอน','ธนาคาร','ยูสเซอร์','ผู้ดำเนินการ','ไฟล์ BO ต้นทาง','แถวต้นทาง','หมายเหตุ'],boStart:0};}
  function hasSide(row,side){return cents(row[`${side}Amount`])!==null&&(row.isPair||!!(realRaw(row[`${side}Raw`])||row[`${side}Date`]||Object.values(row[side]||{}).some(Boolean)));}
  function sideKey(row,side){
    if(!hasSide(row,side))return '';
    const detail=row[side]||{},amount=cents(row[`${side}Amount`]);
    const source=row[`${side}Source`]||{};
    // TMN descriptions repeat across genuine customer transactions. Count
    // their physical source rows, including unmatched cases, before text keys.
    const tmnOrigin=source.fileId?source:row.case?.customer_details?.source_rows?.stm||source;
    if(side==='pm'&&row.lateBbl&&source.fileId&&source.row!=null)return `src:${source.fileId}:${source.row}`;
    if(side==='pm'&&row.company==='UFABET7M'
      &&['0812792075','0639274201'].includes(String(row.account||'').replace(/\D/g,''))
      &&String(tmnOrigin.fileId||'').trim()
      &&/^[1-9][0-9]*$/.test(String(tmnOrigin.row??'')))
      return `src:${tmnOrigin.fileId}:${Number(tmnOrigin.row)}`;
    // Count physical BO rows before display references or operator notes.
    // Shared by all companies, summaries, footers and exports; no pair writes.
    const boOrigin=source.fileId?source:row.case?.customer_details?.source_rows?.bo||source;
    if(side==='bo'&&String(boOrigin.fileId||'').trim()
      &&/^[1-9][0-9]*$/.test(String(boOrigin.row??'')))
      return `src:${boOrigin.fileId}:${Number(boOrigin.row)}`;
    // The verified 7M KB/TMN sources save operator notes in the reference column. These
    // descriptions are not transaction IDs: equal amounts at different
    // times/users/source rows must remain separate in summaries and exports.
    const noteReference=String(detail.reference||'').trim().replace(/\s+/g,'');
    if(side==='bo'&&row.company==='UFABET7M'
      &&['1953583301','0812792075','0639274201'].includes(String(row.account||'').replace(/\D/g,''))
      &&/^(?:ถอนมือ|ฝากมือ|(?:ระบบ|บอท|ยอด)?(?:ไม่|ไม)จับ(?:ยอด)?|โยกเงิน(?:เข้า|ออก)?)$/.test(noteReference)){
      const origin=source.fileId?source:row.case?.customer_details?.source_rows?.bo||source;
      if(origin.fileId&&origin.row!==null&&origin.row!==undefined)
        return `src:${origin.fileId}:${origin.row}`;
      const identity=[row.company,row.account,row.direction,amount,row.boTime||row.boDate||'',detail.user||'',detail.account||''];
      // Without time/user/source identity there is no evidence of a duplicate.
      return `bo-note:${JSON.stringify(identity)}:${identity[4]||identity[5]?'':row.key||row.code||''}`;
    }
    // "โยกเงิน" is a description, not a transaction ID. Verified 7M TMN
    // transfer pairs can repeat the same amount/reference on distinct BO rows.
    if(side==='bo'&&accountDisplayDirection(row)!==directionOf(row.direction)
      &&source.fileId&&source.row!==null&&source.row!==undefined)
      return `src:${source.fileId}:${source.row}`;
    if(detail.reference)return `ref:${providerOf(row.account)}:${row.direction}:${amount}:${String(detail.reference).trim().toLowerCase()}`;
    if(source.fileId&&source.row!==null&&source.row!==undefined)return `src:${source.fileId}:${source.row}`;
    const raw=realRaw(row[`${side}Raw`]);
    if(raw)return `raw:${raw.replace(/\s+/g,' ').toLowerCase()}`;
    return `fallback:${providerOf(row.account)}:${row.direction}:${amount}:${row[`${side}Time`]||''}:${detail.user||''}:${detail.account||''}`;
  }
  function uniqueSides(rows,side){const map=new Map();rows.forEach(row=>{const key=sideKey(row,side);if(key&&!map.has(key))map.set(key,row);});return map;}
  function summarize(rows){
    const pm=uniqueSides(rows,'pm'),bo=uniqueSides(rows,'bo'),review=rows.filter(r=>!r.isPair),pairedPm=uniqueSides(rows.filter(r=>r.isPair),'pm'),pairedBo=uniqueSides(rows.filter(r=>r.isPair),'bo');
    const unmatchedPm=uniqueSides(review,'pm'),unmatchedBo=uniqueSides(review,'bo');
    pairedPm.forEach((_,key)=>unmatchedPm.delete(key));pairedBo.forEach((_,key)=>unmatchedBo.delete(key));
    const pairKeys=new Set(),matched=[];rows.filter(r=>r.isPair).forEach(row=>{const key=`${sideKey(row,'pm')}|${sideKey(row,'bo')}`;if(!pairKeys.has(key)){pairKeys.add(key);matched.push(row);}});
    const crossDay=new Map(),duplicate=new Map();
    rows.filter(r=>r.crossDay).forEach(r=>{const key=sideKey(r,'bo');if(key&&!crossDay.has(key))crossDay.set(key,r);});
    rows.filter(r=>(r.relatedAlerts||[]).some(e=>e.status!=='closed')
      ||(r.kind!=='closed'&&(r.case?.customer_details?.reviewAlerts||[]).some(e=>e.type==='suspected_duplicate'))
      ||(!r.isPair&&/duplicate|ambig|ซ้ำ|กำกวม/i.test(`${r.exType} ${r.reason}`))).forEach(r=>{const key=sideKey(r,'bo')||sideKey(r,'pm')||r.key;if(!duplicate.has(key))duplicate.set(key,r);});
    const total=(map,side)=>[...map.values()].reduce((sum,r)=>sum+(cents(r[`${side}Amount`])||0),0);
    const pmCents=total(pm,'pm'),boCents=total(bo,'bo'),crossDayBoCents=total(crossDay,'bo');
    const waitingBo=uniqueSides(rows.filter(r=>r.waiting),'bo'),waitingBoCents=total(waitingBo,'bo');
    // Display-only intersection: other cross-day cases must not inflate the
    // waiting-source status. Existing financial totals remain unchanged.
    const waitingCrossDay=new Map([...waitingBo].filter(([key])=>crossDay.has(key)));
    const closedWaitingBo=uniqueSides(rows.filter(r=>r.waiting&&r.case?.status==='closed'),'bo');
    return {pmCount:pm.size,pmCents,boCount:bo.size,boCents,waitingBoCount:waitingBo.size,waitingBoCents,closedWaitingBoCount:closedWaitingBo.size,waitingCrossDayCount:waitingCrossDay.size,waitingCrossDayCents:total(waitingCrossDay,'bo'),matchedCount:matched.length,matchedPmCents:matched.reduce((s,r)=>s+(cents(r.pmAmount)||0),0),matchedBoCents:matched.reduce((s,r)=>s+(cents(r.boAmount)||0),0),unmatchedPmCount:unmatchedPm.size,unmatchedPmCents:total(unmatchedPm,'pm'),unmatchedBoCount:unmatchedBo.size,unmatchedBoCents:total(unmatchedBo,'bo'),crossDayCount:crossDay.size,crossDayBoCents,duplicateCount:duplicate.size,duplicateCents:[...duplicate.values()].reduce((s,r)=>s+(cents(r.boAmount)??cents(r.pmAmount)??0),0),diffBeforeCents:pmCents-(boCents-crossDayBoCents-waitingBoCents),diffAfterCents:pmCents-(boCents-waitingBoCents)};
  }
  function providerSheets(company,rows=[]){
    if (company === '3NF') return ['AT ฝ','AT ถ','ASKMEPAY ฝ'];
    if(isSevenM(company))return [...SEVEN_M_SHEETS,...sourceSheets(company)];
    if(isSys123(company))return [...SYS123_SHEETS,...sourceSheets(company)];
    const names=company==='3XB'||rows.some(row=>providerOf(row.account)==='LP')?[...BASE_SHEETS,...LOCALPAY_SHEETS]:[...BASE_SHEETS];
    return [...(XB_COMPANIES.includes(company)?[...names,...ANT_SHEETS]:names),...sourceSheets(company)];
  }
  function rulePanel(company){
    if(isSevenM(company)) return `<details class="mc8-requirements" open><summary>เงื่อนไขกระทบยอด 7M ที่ใช้รอบนี้</summary><div class="mc8-rule-columns"><div><h4>PM · จับคู่ 3 จุด</h4><ul><li>Ref / Ref Id ใน STM PM ↔ Note ของ BO</li><li>User / Username ใน STM PM ↔ User ใน BO</li><li>ยอดเงินจริงของ Provider ↔ ยอด BO</li><li>ATP ฝาก: โอนจริง · ATP ถอน: P2P จ่าย</li><li>COREPAY/CYBERPLUS ฝาก: จำนวนที่ได้รับ</li><li>AZPAY/MYPAY/LOCALPAY ใช้จำนวนเงินตามช่องรายการ</li></ul></div><div><h4>เกณฑ์ปิดเคส</h4><ul><li>เวลาเป็นข้อมูลประกอบ ไม่ใช่คีย์หลัก</li><li>Ref + User + ยอดตรงกัน ปิดได้แม้เวลาต่าง</li><li>User ไม่ครบ ใช้ Ref + ยอดได้เมื่อเป็นคู่เดียวที่ไม่ซ้ำ</li><li>ค้นหาข้ามแถว/ข้ามชีตได้ แต่คู่ซ้ำหรือกำกวมต้องตรวจเพิ่ม</li><li>Note ที่มีข้อความ P2P/MyPay สำเร็จ ระบบค้นหา Ref ภายในข้อความ</li></ul></div><div><h4>STM ธนาคาร</h4><ul><li>ธนาคารปกติรวมฝาก-ถอน D-W ไว้ชีตเดียวต่อบัญชี</li><li>เฉพาะ TMN แยกชีตฝาก D และถอน W</li><li>รองรับ BO/STM เรียงแถวไม่ตรงกัน</li><li>ใช้เวลาที่ใกล้ที่สุดช่วยเลือกคู่เมื่อยอดซ้ำ</li></ul></div></div><p class="mc8-rule-note">สีเขียว = ปิดได้ทันที · สีเหลือง = รอตรวจ · ระบบไม่ปิดจากเวลาใกล้เคียงเพียงอย่างเดียว</p></details>`;
    if(isSys123(company)) return `<details class="mc8-requirements" open><summary>เงื่อนไขกระทบยอดเครือ 123 ที่ใช้รอบนี้</summary><div class="mc8-rule-columns"><div><h4>PM · จุดที่ต้องตรง</h4><ul><li>AUTOPEER / COREPAY / MYPAY / LOCALPAY ฝาก-ถอน: รหัสสมาชิก + เลขบัญชีสมาชิก + ยอด</li><li>AZPAY: เปิดเฉพาะฝาก ใช้รหัสสมาชิก + เลขบัญชีสมาชิก + ยอดฝาก</li><li>CYBERPLUS ฝาก: ใช้ 3 จุด</li><li>CYBERPLUS ถอน: รหัสสมาชิก + ยอดถอนจริง (2 จุด)</li></ul></div><div><h4>เกณฑ์ปิดเคส</h4><ul><li>ต้องเป็นบริษัท Provider และทิศทางเดียวกัน</li><li>ต้องเป็นคู่ 1:1 ที่ไม่ซ้ำ</li><li>เวลาใช้เป็นข้อมูลประกอบ ไม่ใช้แทนตัวตนลูกค้า</li><li>ข้อมูลขาด ขัดกัน หรือหลายคู่คงไว้ให้ Audit ตรวจ</li></ul></div><div><h4>STM ธนาคารปกติ</h4><ul><li>ทุกบริษัทและทุกธนาคารแยกชีตฝาก D / ถอน W ต่อบัญชี</li><li>ไม่มีข้อยกเว้นให้รวม D-W ตามไฟล์ต้นทาง</li><li>เรียงเวลา STM จากน้อยไปมาก โดยวาง STM ซ้ายและ BO ขวา</li><li>BBL ไม่มีเวลา: ใช้บัญชี + วัน + ทิศทาง + ยอด</li><li>KTB และธนาคารที่มีเวลา: ใช้เวลา + ยอด</li></ul></div></div><p class="mc8-rule-note">สีเขียว = หลักฐานครบตามกฎ · สีเหลือง/แดง = ยังห้ามปิดอัตโนมัติ</p></details>`;
    return `<details class="mc8-requirements"><summary>เงื่อนไขกระทบยอดของกลุ่ม XB</summary><ul><li>จับคู่ภายในบริษัท/บัญชี/Provider/ทิศทางเดียวกัน</li><li>STM ธนาคารรวมรายการฝากและถอน D-W ไว้ชีตเดียวต่อบัญชี</li><li>PM ฝากยึด paymentTime ก่อน และใช้ expiredTime เมื่อไม่มี paymentTime</li><li>LOCALPAY ฝาก: เทียบ paymentTime ของ PM กับช่อง “เวลาทำรายการ” ของ BO; ช่อง “เวลา” เป็นเวลาสร้างรายการและไม่ใช้แทนเวลาจริง</li><li>PM ถอนยึด updateTime · ยอดฝากใช้ realAmount · ยอดถอนใช้ช่องเงินจริงของ Provider</li><li>PM เก็บ id ธุรกรรมแยกจาก _id ที่เก็บรหัส 6aa... ห้ามนำสองคอลัมน์นี้มาทับกัน</li><li>BO ถอน: แยกเฉพาะรหัส 6aa... หลัง Sapan:/Spean: เหมือน Text to Columns; ไม่รวมคำว่าโอนจริง สำเร็จ คืน หรือข้อความอื่นที่ตามหลัง</li><li>PM _id ต้องตรงกับรหัสที่แยกจาก BO และยอดจริงต้องตรงกันแบบคู่ 1:1 จึงปิดได้ แม้เวลา/ชื่อ Provider เดิมคลาดเคลื่อน</li><li>กฎ Sapan/_id ใช้กับ AT/AZ/CP/M/LP ที่มี _id เพื่อไม่ให้เคสหลุดเพราะเวลาไม่ตรง</li><li>ช่องหมายเหตุแสดงเฉพาะหมายเหตุ BO จริง; ชื่อวิธีจับคู่ เช่น legacy-rule แสดงในคอลัมน์เงื่อนไขเท่านั้น</li><li>คู่ที่ชัดเจนปิดได้ทันที; คู่ซ้ำ ข้ามวัน หรือหลักฐานไม่ครบจะแสดงไว้ให้ Audit ตรวจ</li></ul></details>`;
  }
  function summaries(rows,names=SHEETS){return Object.fromEntries(names.map(name=>[name,summarize(rows.filter(r=>sheetOf(r)===name))]));}
  function isStatement(row){
    if(sourceSheetOf(row))return false;
    const account=String(row?.account||'').replace(/\D/g,'');
    if(!/^\d{6,}$/.test(account))return false;
    const meta=registryCatalog?.byAccount?.(account);
    if(meta?.bank||meta?.name)return true;
    if(providerOfRow(row)!=='OTHER')return false;
    const info=row?.pm||{};
    return !!(info.bank||info.name||info.user||info.account);
  }
  function shortHolder(name){
    const raw=String(name||'').trim();
    // คุณากร is the account holder's given name, not the honorific "คุณ".
    const normalized=/^คุณากร(?:\s|$)/.test(raw)?raw:raw.replace(/^(นาย|นางสาว|นาง|น\.ส\.|คุณ)\s*/,'');
    const words=normalized.split(/\s+/).filter(Boolean);
    return words[0]||'';
  }
  function statementGroups(rows,company=''){
    const registry=registryCatalog,byAccount=new Map();
    rows.filter(isStatement).forEach(row=>{
      const account=String(row.account),meta=registry?.byAccount?.(account)||{},info=row.pm||{};
      const bank=meta.bank||info.bank||row.bank||'STM',holder=shortHolder(meta.name||info.name||info.user),tmn=String(bank).toUpperCase()==='TMN',splitDirection=tmn||isSys123(company||row.company)||(company||row.company)==='3NF',direction=splitDirection?directionOf(row.direction):'',suffix=splitDirection?(direction==='deposit'?'D':direction==='withdraw'?'W':'ไม่ระบุ'):'D-W',groupId=splitDirection?`${account}:${direction}`:account,base=`STM ${bank}${holder?' '+holder:''} ${suffix}`;
      const group=byAccount.get(groupId)||{key:`statement:${groupId}`,account,direction,base,label:base,rows:[]};
      group.rows.push(row);byAccount.set(groupId,group);
    });
    const duplicates=new Map();byAccount.forEach(group=>duplicates.set(group.base,(duplicates.get(group.base)||0)+1));
    byAccount.forEach(group=>{if(duplicates.get(group.base)>1)group.label=`${group.base} ${group.account.slice(-4)}`;group.label=group.label.slice(0,31);});
    return [...byAccount.values()].sort((a,b)=>a.label.localeCompare(b.label,'th',{numeric:true}));
  }
  function displayKind(row){
    // Use the same waiting-source evidence as the row label and totals, not
    // the underlying workflow state. Closed cases must remain in history.
    if(row.waiting&&row.kind!=='closed')return 'waiting_source';
    return row.kind==='review'&&row.exType==='cross_day'?'pending_next_day':row.kind;
  }
  function filter(rows,pm,direction,status,sheet='all'){
    const statementParts=sheet.startsWith('statement:')?sheet.slice('statement:'.length).split(':'):[],statementAccount=statementParts[0]||'',statementDirection=statementParts[1]||'';
    const accountRows=/^(bo-account:|unassigned-pm:)/.test(sheet)?new Set(accountReviewGroups(rows).find(group=>group.key===sheet)?.rows||[]):null;
    return rows.filter(r=>(pm==='all'||r.account===pm)
      &&(direction==='all'||accountDisplayDirection(r)===direction)
      &&(status==='all'||displayKind(r)===status)
      &&(sheet==='all'||sheet==='summary'||(accountRows?accountRows.has(r):statementAccount?(String(r.account)===statementAccount&&(!statementDirection||directionOf(r.direction)===statementDirection)):sheetOf(r)===sheet)));
  }
  function statusOf(s,complete){
    if(s.closedWaitingBoCount){
      const parts=[`ปิดเคสแล้ว ${s.closedWaitingBoCount} รายการ`];
      if(s.matchedCount)parts.push(`จับคู่แล้ว ${s.matchedCount} รายการ`);
      const pending=s.waitingBoCount-s.closedWaitingBoCount;
      if(pending)parts.push(`ยังรอตรวจ ${pending} รายการ`);
      else parts.push('ปิดด้วยหลักฐาน · ไม่มี STM/PM คู่');
      if(s.unmatchedPmCount||s.unmatchedBoCount>s.waitingBoCount||s.duplicateCount||s.diffAfterCents)parts.push('มีรายการอื่นต้องตรวจ');
      if(!complete)parts.push('ข้อมูลรอบยังไม่ครบ');
      return parts.join(' · ');
    }
    if(s.waitingBoCount&&s.matchedCount){
      const parts=[complete?`จับคู่แล้ว ${s.matchedCount} รายการ`:'ข้อมูลยังไม่ครบ'];
      if(s.waitingCrossDayCount)parts.push(`รอตรวจข้ามวัน ${s.waitingCrossDayCount} รายการ / ${moneyCents(s.waitingCrossDayCents)} บาท`);
      const sameDay=s.waitingBoCount-s.waitingCrossDayCount;
      if(sameDay)parts.push(`รอ STM/PM ${sameDay} รายการ / ${moneyCents(s.waitingBoCents-s.waitingCrossDayCents)} บาท`);
      if(s.unmatchedPmCount||s.unmatchedBoCount>s.waitingBoCount||s.duplicateCount||s.diffAfterCents)parts.push('มีรายการอื่นต้องตรวจ');
      return parts.join(' · ');
    }
    return s.waitingBoCount?'ยังไม่มี STM/PM · รอข้อมูล':!complete?'ข้อมูลยังไม่ครบ':s.diffAfterCents===0&&s.unmatchedPmCount===0&&s.unmatchedBoCount===0&&s.duplicateCount===0?'ยอดตรง':'ต้องตรวจ';
  }
  function waitingCaseNotice(rows){
    const s=summarize(rows),pending=s.waitingBoCount-s.closedWaitingBoCount;
    if(!s.closedWaitingBoCount)return `BO รอ STM/PM ${pending} รายการ · คงเคสรอหลักฐานไว้ ไม่ใช่การโหลดผลรอบงานไม่ครบ`;
    return [s.closedWaitingBoCount?`ปิดเคสด้วยหลักฐานแล้ว ${s.closedWaitingBoCount} รายการ`:'',pending?`ยังรอตรวจ ${pending} รายการ`:'ไม่มีเคสรอตรวจในกลุ่ม BO รอ STM/PM','สถานะปิดเคสแยกจากผลจับคู่ STM/PM'].filter(Boolean).join(' · ');
  }
  function holdForAccount(scopes,company,date,account){
    const identity=String(account||'').replace(/\D/g,'');
    if(!identity||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
    return (scopes||[]).filter(h=>h.company===company&&String(h.account||'').replace(/\D/g,'')===identity
      &&(h.continuous===true?date>=h.business_date&&(!h.effective_end_date||date<h.effective_end_date):date===h.business_date)
      &&String(h.time_from||'00:00:00')==='00:00:00'&&String(h.time_to||'23:59:59')==='23:59:59')
      .sort((a,b)=>String(b.business_date).localeCompare(String(a.business_date)))[0]||null;
  }
  function holdNotice(hold){return hold?`<p role="status" data-account-review-hold><strong>พักตรวจ / รอ STM</strong> · ${esc(hold.reason)} · เริ่มพัก ${esc(hold.business_date)} · คงเคสและยอดเดิม ห้ามยืนยันปิดจากผลนี้</p>`:'';}
  function summaryRow(name,s,complete,key=name,hold=null,labelHint=""){const warning=complete&&(s.diffAfterCents||s.unmatchedPmCount||s.unmatchedBoCount||s.duplicateCount);return `<tr class="${warning||hold?'mc8-warning':''}"><th><button type="button" data-live-sheet="${esc(key)}">${esc(name)}</button>${labelHint?`<small class="sub">${esc(labelHint)}</small>`:""}${holdNotice(hold)}</th><td>${s.pmCount} / ${moneyCents(s.pmCents)}</td><td>${s.boCount} / ${moneyCents(s.boCents)}</td><td>${s.matchedCount} / ${moneyCents(s.matchedPmCents)}</td><td>${s.unmatchedPmCount} / ${moneyCents(s.unmatchedPmCents)}</td><td>${s.unmatchedBoCount} / ${moneyCents(s.unmatchedBoCents)}</td><td>${s.crossDayCount} / ${moneyCents(s.crossDayBoCents)}</td><td>${s.duplicateCount} / ${moneyCents(s.duplicateCents)}</td><td>${moneyCents(s.diffBeforeCents)}</td><td>${moneyCents(s.diffAfterCents)}</td><td>${statusOf(s,complete)}${hold?' · พักตรวจ / รอ STM':''}</td></tr>`;}
  function summaryFooter(rows,complete,pageCount){const s=summarize(rows);return `<tfoot><tr><th>รวม ${pageCount} หน้า</th><td>${s.pmCount} / ${moneyCents(s.pmCents)}</td><td>${s.boCount} / ${moneyCents(s.boCents)}</td><td>${s.matchedCount} / ${moneyCents(s.matchedPmCents)}</td><td>${s.unmatchedPmCount} / ${moneyCents(s.unmatchedPmCents)}</td><td>${s.unmatchedBoCount} / ${moneyCents(s.unmatchedBoCents)}</td><td>${s.crossDayCount} / ${moneyCents(s.crossDayBoCents)}</td><td>${s.duplicateCount} / ${moneyCents(s.duplicateCents)}</td><td>${moneyCents(s.diffBeforeCents)}</td><td>${moneyCents(s.diffAfterCents)}</td><td>${statusOf(s,complete)}</td></tr></tfoot>`;}
  function comparisonBasis(s){
    return s.waitingBoCount
      ?`ผลต่างไม่รวม BO รอ STM/PM ${s.waitingBoCount} รายการ / ${moneyCents(s.waitingBoCents)} บาท${s.closedWaitingBoCount?` (ปิดด้วยหลักฐานแล้ว ${s.closedWaitingBoCount} รายการ แต่ยังไม่มี STM/PM คู่)`:''} · ไม่ใช่การยืนยันยอดตรงหรือปิดเคส`
      :'ผลต่างใช้ฐาน STM/PM − BO ที่มีข้อมูลพร้อมเทียบ · ไม่ใช่การยืนยันปิดเคส';
  }
  function totalsPanel(label,s,complete,amountLabel='ยอด STM / PM'){
    if(label.startsWith('xb-info:'))return `<section class="mc8-source-note" role="status"><b>${esc(label.slice(8))} · ข้อมูลประกอบ ${s.informationCount||0} รายการ</b><p>ไม่เข้าจับคู่ ไม่รวมยอดกระทบยอด ไม่สร้างเคส และไม่ใช่ผลยืนยันยอดตรง</p></section>`;
    const pmLabel=amountLabel==='STM/PM · ยอด'||amountLabel==='ยอด Statement'?'STM / PM':`STM / PM · ${amountLabel}`;
    const rows=[[pmLabel,s.pmCount,s.pmCents,'ไม่รวมธุรกรรมซ้ำจากเคสเตือน'],['BO',s.boCount,s.boCents,'รวมรายการข้ามวัน'],['จับคู่แล้ว',s.matchedCount,s.matchedPmCents,'ยอด STM / PM ของคู่ที่บันทึกไว้'],['ยังไม่จับคู่ STM / PM',s.unmatchedPmCount,s.unmatchedPmCents,'อยู่ในเคสที่ต้องตรวจ'],['ยังไม่จับคู่ BO',s.unmatchedBoCount,s.unmatchedBoCents,'อยู่ในเคสที่ต้องตรวจ'],['BO ข้ามวัน',s.crossDayCount,s.crossDayBoCents,'แยกให้เห็นก่อนรวมเข้า BO'],['ซ้ำ / กำกวม',s.duplicateCount,s.duplicateCents,'ไม่นับซ้ำในยอดฝั่ง'],['ผลต่างก่อนรวมข้ามวัน','—',s.diffBeforeCents,'STM / PM − BO ในวัน'],['ผลต่างหลังรวมข้ามวัน','—',s.diffAfterCents,statusOf(s,complete)]];
    return `<section class="mc8-totals" aria-label="ยอดรวมท้ายตาราง"><h3>ยอดรวมท้ายตาราง · ${esc(label)}</h3><table><thead><tr><th>ฝั่ง / ผลตรวจ</th><th>จำนวน</th><th>ยอด (บาท)</th><th>หมายเหตุ</th></tr></thead><tbody>${rows.map(r=>`<tr><th>${r[0]}</th><td>${r[1]}</td><td>${moneyCents(r[2])}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table><p class="mc8-comparison-basis">${esc(comparisonBasis(s))}</p><p>${complete?'คำนวณจากหลักฐานของรอบที่บันทึกไว้ โดยหักรายการอ้างอิงซ้ำก่อนรวมยอด':'หลักฐานรอบงานยังไม่ครบ ห้ามใช้ยอดนี้ยืนยันปิดงาน'}</p></section>`;
  }

  // Saved 7M reciprocal-transfer matches deliberately pair opposite BO/STM
  // directions. Use the verified statement direction for TMN presentation,
  // without changing saved rows, source identities or reconciliation totals.
  function accountDisplayDirection(row){
    const direction=directionOf(row.direction);
    const tmn=registryCatalog?.ACCOUNTS?.some(a=>a.subco==='7M'&&a.bank==='TMN'&&String(a.account)===String(row.account).replace(/\D/g,''));
    return isSevenM(row.company)&&tmn&&row.isPair&&row.reason==='seven-m-internal-transfer-reciprocal'
      ?direction==='deposit'?'withdraw':direction==='withdraw'?'deposit':direction
      :direction;
  }
  function thaiDirection(row){const direction=accountDisplayDirection(row);return direction==='deposit'?'ฝาก':direction==='withdraw'?'ถอน':'ไม่ระบุ';}
  function secondsBetween(row){
    if(row.pmSource?.noTime||row.boSource?.noTime||!/[ T]\d{2}:\d{2}/.test(row.pmTime||'')||!/[ T]\d{2}:\d{2}/.test(row.boTime||''))return '';
    const a=Date.parse(row.boTime||''),b=Date.parse(row.pmTime||'');
    if(!Number.isFinite(a)||!Number.isFinite(b))return '';
    const sec=Math.abs(Math.round((a-b)/1000)),h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;
    return `${h?'ต่าง '+h+' ชั่วโมง ':''}${m?'ต่าง '+m+' นาที ':''}${!h&&!m||s?s+' วินาที':''}`.trim();
  }
  function auditStatus(row,complete=true){
    // Persisted approval requests take precedence over supplementary BBL
    // evidence. Receiving a statement does not approve the submitted request.
    if(row.case?.status==='pair_pending')return 'รอหัวหน้าอนุมัติ';
    if(row.lateBblResolved)return 'ปิดเคสแล้ว · หลักฐาน BBL เข้าภายหลัง';
    if(row.lateBblUnpaired)return row.case?.status==='closed'?'ปิดเคสแล้ว · ประวัติเคสตรวจ BBL':'ต้องตรวจเพิ่ม · BBL ยังไม่มีคู่ BO ที่ยืนยัน';
    if(row.lateBblPending)return row.case?.status==='closed'?'ปิดเคสแล้ว · ยังไม่มีคู่ BBL ที่ยืนยัน':'ต้องตรวจเพิ่ม · ได้รับ BBL แล้ว ยังไม่ยืนยันคู่';
    if(row.waiting&&row.case?.status==='closed')return 'ปิดเคสแล้ว · ประวัติเคสเดิม · ไม่มี STM/PM คู่';
    if(row.waiting)return 'ยังไม่มี STM/PM · อ่าน BO แล้ว · ยังไม่กระทบยอด';
    const duplicateWarning=(row.relatedAlerts||[]).some(e=>e.status!=='closed')
      ||(row.kind!=='closed'&&(row.case?.customer_details?.reviewAlerts||[]).some(e=>e.type==='suspected_duplicate'));
    if(row.kind==='closed')return 'ปิดเคสแล้ว';
    if(!complete)return 'ต้องตรวจเพิ่ม · ข้อมูลรอบไม่ครบ';
    const pm=cents(row.pmAmount),bo=cents(row.boAmount);
    const equalPair=hasSide(row,'pm')&&hasSide(row,'bo')&&pm!==null&&pm===bo;
    if(row.kind==='matched')return duplicateWarning?'ต้องตรวจเพิ่ม · สงสัยเติมซ้ำ':equalPair?'ปิดได้ทันที':'ต้องตรวจเพิ่ม · หลักฐานคู่ไม่สมบูรณ์';
    if(row.kind==='advisory')return 'แจ้งข้อมูล · ไม่ต้องยืนยัน';
    if(row.kind==='pending_next_day'||row.exType==='cross_day')return 'ค้างรอข้อมูลข้ามวัน · รอข้อมูลของวันถัดไป'+(duplicateWarning?' · สงสัยเติมซ้ำ':'');
    if(row.exType==='manual_review')return 'ยอดจับคู่แล้ว · รอตรวจหลักฐานเติมมือ';
    // Equal amounts alone do not resolve an open exception. Only the same
    // verified source-evidence gate used by production quick-close can allow it.
    return equalPair&&row.case?._quickSourceEvidence&&row.case.status==='open'?'ปิดได้ทันที':'ปิดไม่ได้/ต้องตรวจ';
  }
  function canOpenRealCase(row,complete=true){
    if(!row?.case?.id)return false;
    const persistedStatus=String(row.case.status||'').toLowerCase();
    if(['closed','approved','damage','cancelled','pair_pending'].includes(persistedStatus))return false;
    // BO-only rows (including PM accounts borrowed from another company) are
    // intentionally not reconcilable until their STM/PM evidence arrives.
    // Once the database has materialized a real open exception UUID, Audit
    // must still be able to open that case to attach evidence or investigate.
    // Do not hide the action merely because its display status says "waiting".
    if(row.waiting)return true;
    const result=auditStatus(row,complete);
    // ปุ่มนี้ใช้เฉพาะรายการที่หลักฐานรอบกระทบยอดยังปิดไม่ได้จริง
    // แถวที่จับคู่/ปิดได้ และประวัติเคสที่ปิดแล้ว ยังดูได้แต่ห้ามเสนอให้เปิดซ้ำ
    return result==='ปิดไม่ได้/ต้องตรวจ'
      ||result.startsWith('ต้องตรวจเพิ่ม')
      ||result.startsWith('ค้างรอข้อมูลข้ามวัน')
      ||result.startsWith('ยอดจับคู่แล้ว · รอตรวจ');
  }
  function toneOf(status){return status==='รอหัวหน้าอนุมัติ'?'neutral':status==='ปิดได้ทันที'||status.startsWith('ปิดเคสแล้ว')||status.startsWith('แจ้งข้อมูล')?'success':status.startsWith('ยังไม่มี STM/PM')||status.startsWith('ต้องตรวจเพิ่ม')||status.startsWith('ค้างรอข้อมูลข้ามวัน')||status.startsWith('ยอดจับคู่แล้ว')?'warning':'error';}
  function canCreateBorrowedWaitingCase(row,complete=true){
    return complete&&row?.company==='MR9'&&row.waiting===true&&!row.case
      &&isBorrowAccount(row.boAccountLabel||row.account,'MR9')
      &&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.boSource?.fileId||'')
      &&Number.isInteger(Number(row.boSource?.row))&&Number(row.boSource.row)>0
      &&['deposit','withdraw'].includes(row.direction)&&Number.isFinite(Number(row.boAmount))&&Number(row.boAmount)>0
      &&row.pmSource==null&&row.pmAmount==null&&!hasSide(row,'pm');
  }
  const waitingCaseKey=row=>`${row.company}|${row.boSource?.fileId}|${row.boSource?.row}`;
  function caseControl(row,complete,activeHold,createWaiting=false,busy=false){
    if(row.case?.id&&row.case.status==='pair_pending')return '<button type="button" class="mc8-pending-approval" disabled aria-disabled="true">รอหัวหน้าอนุมัติ</button>';
    if(createWaiting&&!activeHold&&canCreateBorrowedWaitingCase(row,complete))return `<button type="button" data-live-waiting-case="${esc(row.key)}" ${busy?'disabled aria-disabled="true"':''}>${busy?'กำลังเปิดเคส…':'เปิดเคสจริง'}</button>`;
    if(!canOpenRealCase(row,complete))return '';
    return `<button type="button" data-live-case="${esc(row.key)}">${activeHold?'ดูเคสพักตรวจ':'เปิดเคสจริง'}</button>`;
  }
  function exportTones(rows,complete,statusIndex){
    const tones=rows.map(row=>toneOf(auditStatus(row,complete)));
    return {
      rowTones:tones.map(tone=>tone==='success'?'':tone),
      cellTones:tones.map(tone=>{const cells=[];cells[statusIndex]=tone;return cells;}),
    };
  }
  function amountDiff(row){if(row.waiting||row.lateBblUnpaired||row.lateBblPending)return '';const pm=cents(row.pmAmount),bo=cents(row.boAmount);return pm===null&&bo===null?'':((pm||0)-(bo||0))/100;}
  function detail(row,side,key){return (side==='pm'?row.pmDisplay||row.pm:row?.[side])?.[key]??'';}
  function sourceColumns(row){
    if(ambOrderWithdrawal(row))return {time:'update_date',amount:'amount'};
    const ant=providerOf(row.account)==='ANT';
    // Persisted 7M CYBERPLUS cases retain the amount but may not carry the
    // pair's column metadata. Their Thai template must not fall back to the
    // unrelated realAmount column and hide a saved STM amount.
    if(isSevenM(row.company)&&providerOf(row.account)==='CY')return {
      time:row.pmSource?.timeColumn||'วันที่ทำรายการ',
      amount:row.pmSource?.amountColumn||'จำนวนเงิน',
    };
    const time=row.pmSource?.noTime?'ไม่มีเวลาใน STM':row.pmSource?.timeColumn||(ant?'รอยืนยันช่องเวลา ANT':row.direction==='withdraw'?'updateTime':'paymentTime');
    const amount=row.pmSource?.amountColumn||(ant?'รอยืนยันช่องยอด ANT':row.direction==='deposit'?'realAmount':catpayDisplayEnabled(row)&&/CATPAY/i.test(row.account)?'transferredAmount':/^(AT|M)$/.test(providerOf(row.account))?'transferredAmount':'amount');
    return {time,amount};
  }
  function ambOrderWithdrawal(row){
    const check=(row.case?.customer_details||row.case?.customerDetails)?.matchingCheck;
    return row.company==='3NF'&&/^(ASKMEPAY|THPAY)$/i.test(row.account||'')&&directionOf(row.direction)==='withdraw'
      &&[row.ambPolicy,check?.policy].includes('3nf-amb-askmepay-withdraw-v1');
  }
  function ambCaseExplanation(item){
    if(String(item?.company||'').toUpperCase()!=='3NF')return '';
    const check=(item.customerDetails||item.customer_details)?.matchingCheck;
    if(check?.policy==='3nf-amb-bank-3h-v1'&&check.message)return check.message;
    if(!/(?:AUTOPEER|ASKMEPAY|THPAY)/i.test(String(item?.account||'')))return '';
    if(['3nf-amb-pm-3h-v2','3nf-amb-askmepay-withdraw-v1'].includes(check?.policy)&&check.message)return check.message;
    return 'ผลตรวจเดิมของ 3NF PM: ตรวจยูส ยอด เวลา และคู่กำกวมตามรอบที่บันทึกไว้ ยังไม่ได้รันประเมินใหม่ด้วยกรอบ 3 ชั่วโมง';
  }
  function catpayDisplayEnabled(item){const co=String(item?.company||'').toUpperCase(),day=item?.date||item?.business_date||item?.bo_date||item?.stm_date;return ['3XB','MR9'].includes(co)||co==='MC8'&&/^\d{4}-\d{2}-\d{2}$/.test(String(day||''))&&day>='2026-12-21';}
  function catpayCaseExplanation(item){
    if(!catpayDisplayEnabled(item)||!/CATPAY/i.test(String(item?.account||'')))return '';
    const check=(item.customerDetails||item.customer_details)?.matchingCheck;
    if(check?.policy==='catpay-time-window-v1'&&check.message)return check.message;
    const deposit=directionOf(item.direction)==='deposit',type=item.type||item.ex_type;
    const identity=deposit?'customerId / User':'transactionId / รหัส';
    const fields=`${identity} + ${deposit?'realAmount':'transferredAmount'} + ${deposit?'paymentTime':'updateTime'}`;
    if(type==='missing_stm'||type==='missing_bo')return `ผลตรวจเดิม: ยังไม่พบคู่ ${type==='missing_stm'?'PM':'BO'} ที่ผ่าน ${fields} ครบ — ยังสรุปว่าเวลาเกินกรอบไม่ได้`;
    return `ผลตรวจเดิม: ${item.typeName||item.type_name||type||'รอตรวจ'} — ต้องตรวจ ${fields} และคู่ซ้ำ/กำกวม ไม่สรุปจากเกณฑ์เวลาอย่างเดียว`;
  }
  function sourceCondition(row){
    if(row.waiting)return row.reason;
    if(row.company==='3NF'){
      if(row.ambPolicy==='3nf-amb-bank-3h-v1')return `AMB: เวลา/วันที่มีผล ↔ ${row.direction==='deposit'?'Slip Date':'Date'} + Amount · กรอบ 3 ชั่วโมง (10800 วินาที) · คู่เดียวตามกฎ`;
      if(ambOrderWithdrawal(row)){
        const explanation=row.isPair?`รหัสอ้างอิงและยอดตรง · update_date ↔ Date ต่าง ${secondsBetween(row)} · กรอบ 3 ชั่วโมง (10800 วินาที) · คู่เดียวไม่กำกวม`:ambCaseExplanation(row.case);
        return `AMB: orderId ↔ THPAY Order ID + amount ↔ Amount + update_date ↔ Date · ${explanation}`;
      }
      const source=sourceColumns(row),pm=providerOfRow(row)!=='OTHER';
      const fields=pm?`${/ASKMEPAY/.test(row.account)?'payer_username':'Username'} + ${source.amount} + ${source.time}`:`เวลา/วันที่มีผล ↔ ${row.direction==='deposit'?'Slip Date':'Date'} + Amount`;
      return `AMB: ${fields} · ${row.isPair?'คู่เดียวตามกฎ':ambCaseExplanation(row.case)||'ยังไม่พบคู่ครบตามกฎ ต้องตรวจหลักฐาน/เวลา/คู่ซ้ำ'}`;
    }
    const catpay=catpayDisplayEnabled(row)&&/CATPAY/i.test(row.account||'');
    if(catpay&&row.isPair&&Number.isFinite(row.catpayTimeToleranceSec)){
      const source=sourceColumns(row),identity=row.direction==='deposit'?'customerId / User':'transactionId / รหัส';
      return `CATPAY: ${identity} และ ${source.amount} ตรงกัน · ${source.time} ต่าง ${secondsBetween(row)} · กรอบ ${row.catpayTimeToleranceSec} วินาที · คู่เดียวไม่กำกวม`;
    }
    const s=sourceColumns(row),source=row.pmSource||{},balance=n=>n===null||n===undefined||n===''?'—':Number(n).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
    const noTimeContext=source.noTime&&source.fileId
      ? [`STM ไฟล์ ${source.fileName||source.fileId}`,
          `หน้า ${source.page??'ไม่ระบุ'} · แถวต้นฉบับ ${source.sourceLine??source.row??'ไม่ระบุ'}`,
          source.statementOrder!=null?`ลำดับใน Statement ${source.statementOrder}`:'',
          source.balance!=null?`ยอดคงเหลือ ${balance(source.balance)}`:'',
          source.previousBalance!=null?`ก่อนหน้า ${balance(source.previousBalance)}`:'',
          source.nextBalance!=null?`ถัดไป ${balance(source.nextBalance)}`:''].filter(Boolean).join(' · ')
      :'';
    const reason=catpay&&row.case&&row.kind!=='closed'?catpayCaseExplanation(row.case):row.reason||'';
    return [reason,`เวลา PM: ${s.time}`,`ยอด PM: ${s.amount}`,noTimeContext].filter(Boolean).join(' · ');
  }
  function allExportRow(row,complete){
    const status=auditStatus(row,complete),bo=row.bo||{},pm=row.pmDisplay||row.pm||{};
    const state=row.case?.status==='pair_pending'?'รอหัวหน้าอนุมัติ':row.kind==='closed'?'ปิดเคสแล้ว':row.waiting?'รอ STM/PM':row.kind==='matched'?'คู่สำเร็จ':row.kind==='advisory'?'แจ้งข้อมูล':displayKind(row)==='pending_next_day'?'ค้างรอข้อมูลข้ามวัน':'รอตรวจ';
    const sources=sourceColumns(row);
    const boNote=bo.providerReference||sapanProviderId(bo.note)||sapanProviderId(row.boRaw)||row.boRaw||bo.note||'';
    return [row.pmTime||'',numeric(row.pmAmount)??'',pm.account||'',pm.tail||'',pm.bank||'',pm.name||pm.user||'',pm.user||'',pm.reference||'',row.pmDisplayRaw||row.pmRaw||pm.note||'',row.boTime||'',numeric(row.boAmount)??'',bo.account||'',bo.tail||'',bo.bank||'',bo.name||bo.user||'',bo.user||'',bo.reference||'',boNote,row.lateBbl?'หลักฐาน BBL ภายหลัง':row.waiting?'BO รอ STM/PM':row.isPair?'จับคู่ได้':'Exception',state,row.code||row.key,row.account||'',thaiDirection(row),secondsBetween(row),sourceCondition(row),row.case?.resolution_note||'',[`STM/PM ${row.pmSource?.row??''}`,`BO ${row.boSource?.row??''}`,row.waiting?'':`เวลา ${sources.time}`,row.waiting?'':`ยอด ${sources.amount}`].filter(v=>v&&!v.endsWith(' ')).join(' · '),amountDiff(row),status];
  }
  function leftExportValue(header,row){
    if(row.company==='3NF'){
      const selected={Username:row.pm?.user||'',payer_username:row.pm?.user||'','Updated Date':row.pmTime||'',update_date:row.pmTime||'',Amount:numeric(row.pmAmount)??'',amount:numeric(row.pmAmount)??'','Base Amount':numeric(row.pmAmount)??'',Status:row.isPair?'SUCCESS':'REVIEW',status:row.isPair?'SUCCESS':'REVIEW'};
      if(Object.prototype.hasOwnProperty.call(selected,header))return selected[header];
    }
    const pm=row.pm||{},provider=providerOf(row.account),code=(provider==='AT'?'autopeer':provider==='AZ'?'azpay':provider==='CP'?'corepay':provider==='LP'?'localpay':'mypays24');
    const source=sourceColumns(row),sourceTime=header=>header===source.time?row.pmTime||'':'';
    const amountValue=(...names)=>names.includes(source.amount)?(numeric(row.pmAmount)??''):'';
    const transactionRef=pm.transactionReference||pm.reference||'',providerRef=pm.providerReference||'';
    const values={id:pm.sourceId||transactionRef||row.code,amount:amountValue('amount'),provider:code,status:['matched','advisory','closed'].includes(row.kind)?'SUCCESSED':'REVIEW',requestTime:'',fee:'',reference:transactionRef||row.code,merchantRef:transactionRef||row.code,customerId:pm.user||'',systemRef:transactionRef||row.code,systemOrderNo:transactionRef||row.code,transactionId:(row.bo||{}).reference||row.code,bankCode:pm.bank||'',bankAccountNo:pm.account||'',bankAccountName:pm.name||'',updateTime:sourceTime('updateTime'),gatewayId:'',site:'',transferredAmount:amountValue('transferredAmount'),_id:providerRef,submitStatus:'',paymentMethods:'','gateway.name':code,'gateway.id':code,realAmount:amountValue('realAmount'),payee:pm.name||'',paymentTime:sourceTime('paymentTime'),expiredTime:sourceTime('expiredTime'),reason:sourceCondition(row),
      'วันที่':row.pmTime||'','วันที่ทำรายการ':row.pmTime||'','วันเวลาอัพเดต':row.pmTime||'','วัน/เวลา':row.pmTime||'','Ref':pm.reference||row.code,'Ref Id':pm.reference||row.code,'Payment Id':pm.paymentId||'',Username:pm.user||'','user ที่ฝาก':pm.user||'','ยูสเซอร์':pm.user||'','รหัสสมาชิก':pm.user||'','ธนาคาร':pm.bank||'','ธนาคารต้นทาง':pm.bank||'','เลขบัญชี':pm.account||'','เลขบัญชีที่โอน':pm.account||'','เลขบัญชีสมาชิก':pm.account||'','ชื่อ - นามสกุล ผู้รับ':pm.name||'','แจ้งถอน':numeric(row.pmAmount)??'','สร้างฝาก':numeric(row.pmAmount)??'','โอนจริง':amountValue('โอนจริง','realAmount'),'P2P จ่าย':amountValue('P2P จ่าย','p2pจ่าย','transferredAmount'),'จำนวนเงิน':amountValue('จำนวนเงิน','amount','transferredAmount'),'จำนวนเงินฝาก':numeric(row.pmAmount)??'','จำนวนเงินถอน':numeric(row.pmAmount)??'','จำนวนที่ได้รับ':amountValue('จำนวนที่ได้รับ'),'จำนวนที่ฝาก':numeric(row.pmAmount)??'','รวมหักเงิน':amountValue('รวมหักเงิน'),'ค่าธรรมเนียม':'','Progress':'','Status':['matched','advisory','closed'].includes(row.kind)?'SUCCESSED':'REVIEW','สถานะ':['matched','advisory','closed'].includes(row.kind)?'SUCCESSED':'REVIEW'};
    return values[header]??'';
  }
  function boStartOf(template){return Number.isInteger(template?.boStart)?template.boStart:(template?.headers||[]).indexOf('รหัส');}
  function boTransactionSourceTime(row){
    if(row.boTransactionTime)return row.boTransactionTime;
    // Old runs may lack hydrated source metadata. Use only the identified BO
    // transaction-export row, never substitute its creation time for execution.
    const parts=String(row.boRaw||'').split(/\s*\|\s*/);
    if(parts.length<12||!row.bo?.reference||parts[0]!==String(row.bo.reference)
      ||! /^(ฝาก|ถอน)$/.test(parts[2])||cents(parts[6])!==cents(row.boAmount))return '';
    const time=parts[9]||'';
    return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(time)?time.replace('T',' '):'';
  }
  function providerExportRow(template,row,complete){
    const headers=template.headers||[],boStart=boStartOf(template),values=headers.map((header,index)=>index<boStart&&!row.waiting?leftExportValue(header,row):'');
    const bo=row.bo||{},boNote=bo.providerReference||sapanProviderId(bo.note)||sapanProviderId(row.boRaw)||bo.note||'',boValues=[bo.reference||row.code,row.boTime||'',thaiDirection(row),bo.origin||'ออโต้',bo.user||'',bo.bank||row.account||'',numeric(row.boAmount)??'',row.direction==='deposit'?(numeric(row.boAmount)??''):0,'',boTransactionSourceTime(row),boNote,bo.performedBy||''];
    BO_HEADERS.forEach((header,index)=>{const target=headers.indexOf(header,boStart);if(target>=0)values[target]=boValues[index];});
    const compact={เวลา:row.boTime||'',ประเภท:thaiDirection(row),'ยูสเซอร์':bo.user||'','บัญชี':bo.account||bo.name||'','บัญชีบริษัท':row.account||'','ยอดเงิน':numeric(row.boAmount)??'',โบนัส:0,'โน้ต':boNote,'ผู้ดำเนินการ':bo.performedBy||'','แก้ไข':''};
    BO_COMPACT_HEADERS.forEach(header=>{const target=headers.indexOf(header,boStart);if(target>=0)values[target]=compact[header];});
    if(template.name===BORROW_SHEET||template.boOnly){values[headers.indexOf('ธนาคาร')]=row.boAccountLabel||row.account||'';values[headers.indexOf('BO ฝาก')]=row.direction==='deposit'?numeric(row.boAmount):'';values[headers.indexOf('BO ถอน')]=row.direction==='withdraw'?numeric(row.boAmount):'';values[headers.indexOf('ไฟล์ BO ต้นทาง')]=row.boSource?.fileName||row.boSource?.fileId||'';values[headers.indexOf('แถวต้นทาง')]=row.boSource?.row??'';}
    return [...values,sourceCondition(row),secondsBetween(row),amountDiff(row),auditStatus(row,complete)];
  }
  function statementExportRow(row,index,company,date,complete){return [index+1,company,date,row.account,thaiDirection(row),row.pmTime||'',numeric(row.pmAmount)??'',detail(row,'pm','account'),detail(row,'pm','tail'),detail(row,'pm','bank'),detail(row,'pm','name')||detail(row,'pm','user'),detail(row,'pm','reference'),row.boTime||'',numeric(row.boAmount)??'',detail(row,'bo','user'),detail(row,'bo','name')||detail(row,'bo','user'),detail(row,'bo','reference'),secondsBetween(row),sourceCondition(row),amountDiff(row),auditStatus(row,complete)];}
  function totalRow(headers,rows,amountHeader){
    const result=Array(headers.length).fill(''),pmIndex=headers.indexOf(amountHeader),boIndex=Math.max(headers.lastIndexOf('จำนวน'),headers.lastIndexOf('ยอดเงิน'),headers.lastIndexOf('ยอด BO'),headers.lastIndexOf('BO · ยอด')),diffIndex=headers.indexOf('ผลต่างยอด'),statusIndex=headers.indexOf('สถานะ Audit');
    result[0]='รวม';
    if(pmIndex>=0)result[pmIndex]=rows.reduce((sum,row)=>sum+(numeric(row[pmIndex])||0),0);
    if(boIndex>=0)result[boIndex]=rows.reduce((sum,row)=>sum+(numeric(row[boIndex])||0),0);
    for(const header of ['BO ฝาก','BO ถอน']){const index=headers.indexOf(header);if(index>=0)result[index]=rows.reduce((sum,row)=>sum+(numeric(row[index])||0),0);}
    const waiting=rows.some(row=>/ยังไม่มี STM\/PM|รอ STM\/PM/.test(String(row[statusIndex]||'')));
    if(diffIndex>=0)result[diffIndex]=waiting?'':(pmIndex>=0?result[pmIndex]:0)-(boIndex>=0?result[boIndex]:0);
    if(statusIndex>=0)result[statusIndex]=`รวม ${rows.length.toLocaleString('th-TH')} รายการ`;
    if(waiting&&statusIndex>=0)result[statusIndex]+=' · ยังรอ STM/PM · ยังไม่กระทบยอด';
    return result;
  }
  function pmAmountHeader(headers,sheet){
    if(headers.includes('Base Amount'))return 'Base Amount';
    if(headers.includes('Amount'))return 'Amount';
    if(sheet.startsWith('statement:'))return 'ยอด Statement';
    if(sheet==='all'||/^(bo-account:|unassigned-pm:)/.test(sheet))return 'STM/PM · ยอด';
    const deposit=sheet.endsWith('ฝ');
    const candidates=deposit
      ? ['realAmount','โอนจริง','จำนวนที่ได้รับ','จำนวนเงินฝาก','จำนวนที่ฝาก','จำนวนเงิน','สร้างฝาก']
      : ['transferredAmount','P2P จ่าย','จำนวนเงินถอน','จำนวนเงิน','รวมหักเงิน','amount','แจ้งถอน'];
    return candidates.find(header=>headers.includes(header))||'';
  }
  function providerTemplates(schema,company,rows=[]){
    return [...standardProviderTemplates(schema,company,rows),...sourceSheets(company).map(boOnlyTemplate)];
  }
  function standardProviderTemplates(schema,company,rows=[]){
    if(company==='3NF')return providerSheets(company,rows).map(name=>{
      const left=name.startsWith('ASKMEPAY')?['payer_username','amount','update_date','status']:['Username',name.endsWith('ถ')?'Base Amount':'Amount','Updated Date','Status'];
      return {name,headers:[...left,null,...BO_COMPACT_HEADERS],boStart:left.length+1};
    });
    const base=(schema?.sheets||[]).filter(template=>BASE_SHEETS.includes(template.name));
    if(isSevenM(company))return SEVEN_M_SHEETS.map(name=>{const left=[...(SEVEN_M_LEFT[name]||[])],headers=[...left,null,...BO_COMPACT_HEADERS];return {name,headers,boStart:left.length+1};});
    if(isSys123(company))return SYS123_SHEETS.map(name=>{const left=[...(SYS123_LEFT[name]||[])],headers=[...left,null,...BO_COMPACT_HEADERS];return {name,headers,boStart:left.length+1};});
    const ant=XB_COMPANIES.includes(company)?ANT_SHEETS.map(name=>{
      const left=['วัน/เวลา','Ref Id','Username','เลขบัญชี','ชื่อ - นามสกุล ผู้รับ',name.endsWith('ฝ')?'จำนวนเงินฝาก':'จำนวนเงินถอน','สถานะ'];
      return {name,headers:[...left,null,...BO_COMPACT_HEADERS],boStart:left.length+1};
    }):[];
    if(!providerSheets(company,rows).includes('LP ถ'))return [...base,...ant];
    const withdrawal=base.find(template=>template.name==='AZ ถ'),deposit=base.find(template=>template.name==='AZ ฝ');
    return [...base,
      ...ant,
      withdrawal&&{...withdrawal,name:'LP ถ',headers:[...withdrawal.headers]},
      deposit&&{...deposit,name:'LP ฝ',headers:[...deposit.headers]},
    ].filter(Boolean);
  }
  function waitingStatements(coverage,company,rows=[]){
    const seen=new Set(),arrived=new Set(rows.filter(r=>r.lateBbl).map(r=>lateBblDisplay.scopeKey(r.company,r.account,r.direction)));
    return (coverage?.missing||[]).filter(item=>{
      const key=[item.company,item.identity,item.direction].join('|');
      if(item.kind!=='STM'||item.company!==company||seen.has(key)||arrived.has(lateBblDisplay.scopeKey(company,item.identity,item.direction)))return false;
      seen.add(key);return true;
    }).map(item=>{
      const meta=registryCatalog?.byAccount?.(item.identity)||{};
      return {...item,label:[meta.bank||item.label||'STM',shortHolder(meta.name),item.identity].filter(Boolean).join(' ')};
    });
  }
  function waitingStatementPanel(waiting){
    if(!waiting.length)return '';
    return `<section class="mc8-summary mc8-warning" role="status"><h3>บัญชีที่ยังรอ STM · ยังไม่กระทบยอด</h3><p>มี BO ในรอบนี้ แต่ยังไม่มี STM ของบัญชีและประเภทนี้ ยอดด้านล่างไม่ใช่ยอดจับคู่ ไม่รวมในผลต่าง และห้ามใช้ยืนยันปิดงาน</p><div class="mc8-summary-scroll"><table><thead><tr><th>บัญชี</th><th>ประเภท</th><th>BO รายการ / ยอด</th><th>STM</th><th>สถานะ</th></tr></thead><tbody>${waiting.map(item=>`<tr><th>${esc(item.label)}</th><td>${item.direction==='deposit'?'ฝาก':item.direction==='withdraw'?'ถอน':'ไม่ระบุ'}</td><td>${esc(item.rows)} / ${moneyCents(Math.round(Number(item.amount)*100))}</td><td>ยังไม่มีข้อมูล</td><td>รอ STM · ยังไม่กระทบ</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  const XB_INFO_NAMES=['เก็บ','ฝาก AFF','โบนัส','ยกเลิก'];
  const XB_INFO_HEADERS=['รหัส','เวลา BO','ประเภท','ประเภทดำเนินการ','ยูสเซอร์','บัญชี BO','จำนวน','ผู้ดำเนินการ','หมายเหตุ','ไฟล์ BO ต้นทาง','แถวต้นทาง','สถานะข้อมูล'];
  function informationSheets(records,company){
    if(!INFORMATION_COMPANIES.includes(company))return [];
    const names=isSevenM(company)?XB_INFO_NAMES.filter(name=>(records||[]).some(r=>r.infoCategory===name)):XB_INFO_NAMES;
    return names.map(name=>({name,headers:[...XB_INFO_HEADERS],rows:(records||[]).filter(r=>r.infoCategory===name).map(r=>[r.ref||'',stamp({date:r.boDate||r.date,sec:r.boSec??r.sec}),r.originalType||'',r.operation||'',r.memberCode||'',r.boIdentityRaw||r.account||'',r.amount,r.performedBy||r.username||'',r.note||'',r.sourceFile||'',r.rowNo,'ข้อมูลประกอบ · ไม่กระทบยอด · ไม่เป็นเคส'])}));
  }
  function buildAuditExportSheets(rows,company,date,complete=true,schema=root.MC8SheetSchema,coverage=null,information=null){
    if(!schema?.sheets?.length)throw new Error('ไม่พบโครงหัวตาราง Audit');
    const orderedRows=chronologicalRows(rows),allRows=orderedRows.map(row=>allExportRow(row,complete)),allTones=exportTones(orderedRows,complete,ALL_HEADERS.length-1);
    const allTotal=Array(ALL_HEADERS.length).fill(''),allSummary=summarize(rows);allTotal[ALL_HEADERS.indexOf('ผลตรวจระบบ')]='รวม';allTotal[ALL_HEADERS.indexOf('สถานะ Audit')]=`${rows.length.toLocaleString('th-TH')} รายการ`;allTotal[ALL_HEADERS.indexOf('BO · ยอด')]=allSummary.boCents/100;allTotal[ALL_HEADERS.indexOf('STM/PM · ยอด')]=allSummary.pmCents/100;allTotal[ALL_HEADERS.indexOf('ผลต่างยอด')]=allSummary.diffAfterCents/100;allTotal[ALL_HEADERS.length-1]='รวมทุกสถานะ';
    // Use the same disjoint account partition as the web. Never export a second
    // provider/statement copy of these rows, or invent a match for PM-only rows.
    const usedNames=new Set(['ข้อมูลทั้งหมด','สรุป','รอ STM'].map(name=>name.toLowerCase()));
    const groups=accountReviewGroups(rows).map(group=>{
      const full=group.label.replace(/[\\/?*\[\]:]/g,' ').replace(/^'+|'+$/g,'').trim()||'ไม่ระบุบัญชี';
      const tail=group.direction?` ${thaiDirection({direction:group.direction})}`:'';
      const base=full.length>31&&tail?full.slice(0,31-tail.length)+tail:full;
      let name=base.slice(0,31),suffix=1;
      while(usedNames.has(name.toLowerCase())){const tail=` (${suffix++})`;name=base.slice(0,31-tail.length)+tail;}
      usedNames.add(name.toLowerCase());
      return {...group,name};
    });
    const summaryRows=groups.map(group=>{const s=summarize(group.rows),issues=group.rows.filter(r=>['review','pending_next_day'].includes(r.kind)).length,directions=new Set(group.rows.map(accountDisplayDirection));return [group.name,group.label,directions.size===1?(directions.has('deposit')?'ฝาก':'ถอน'):'ฝาก-ถอน',s.pmCount,s.pmCents/100,s.boCents/100,s.diffAfterCents/100,issues,[statusOf(s,complete),group.labelHint].filter(Boolean).join(' · ')];});
    const summaryTones=summaryRows.map(row=>row[6]!==0||row[7]>0?'warning':'');
    const sheets=[
      {name:'ข้อมูลทั้งหมด',headers:[...ALL_HEADERS],rows:allRows,...allTones,widths:ALL_HEADERS.map(header=>/บัญชีบริษัท|เหตุผล|หมายเหตุ|ต้นฉบับ|สถานะ/.test(header)?38:/เวลา|อ้างอิง|เอกสาร/.test(header)?26:/ยอด|จำนวน|ผลต่าง/.test(header)?16:20),footerRows:[allTotal]},
      {name:'สรุป',headers:['ชีต','ชื่อบัญชีเต็มตาม BO / STM ไม่มี BO','ประเภท','จำนวน STM/PM','รวมยอด STM/PM','รวมยอด BO','ผลต่าง','รายการต้องตรวจ','สถานะ'],rows:summaryRows,rowTones:summaryTones,widths:[34,56,12,16,20,20,18,18,summaryRows.some(row=>String(row[8]).startsWith('จับคู่แล้ว '))?90:32],footerRows:[['รวม','','',allSummary.pmCount,allSummary.pmCents/100,allSummary.boCents/100,allSummary.diffAfterCents/100,rows.filter(r=>['review','pending_next_day'].includes(r.kind)).length,complete?'ครบตามรอบ':'ข้อมูลยังไม่ครบ']]},
    ];
    if(rows.some(isExcludedAccountSheetRow))sheets[1].footerRows[0][1]='รวมยอดต้นทางเดิม รวม BO - ฝากที่ไม่สร้างชีต (ตรวจในข้อมูลทั้งหมด)';
    for(const group of groups){
      // Match the 7M CYBERPLUS deposit screen: STM amount is column D.
      // Append the existing universal audit details rather than discard them.
      if(isSevenM(company)&&group.rows.every(row=>providerOf(row.account)==='CY'&&directionOf(row.direction)==='deposit')){
        const scoped=chronologicalRows(group.rows),view=tableView(scoped,company,date,complete,'CY ฝ',schema);
        const auditHeaders=[...ALL_HEADERS,'BO · ผู้ดำเนินการ','ไฟล์ BO ต้นทาง','BO ฝาก','BO ถอน'];
        const headers=[...view.headers,...auditHeaders],data=scoped.map((row,index)=>[...view.rows[index],...allExportRow(row,complete),row.bo?.performedBy||'',row.boSource?.fileName||row.boSource?.fileId||'',hasSide(row,'bo')?row.boAmount:'','']);
        const s=summarize(scoped),footer=totalRow(headers,data,'จำนวนเงิน'),offset=view.headers.length;
        footer[offset+ALL_HEADERS.indexOf('STM/PM · ยอด')]=s.pmCents/100;
        footer[offset+ALL_HEADERS.indexOf('BO · ยอด')]=s.boCents/100;
        footer[offset+ALL_HEADERS.indexOf('ผลต่างยอด')]=s.diffAfterCents/100;
        sheets.push({name:group.name,headers,rows:data,...exportTones(scoped,complete,view.headers.indexOf('สถานะ Audit')),footerRows:[footer],widths:headers.map(header=>/เวลา|บัญชี|เหตุผล|หมายเหตุ/.test(header||'')?30:20)});
        continue;
      }
      const borrowed=group.rows.some(combinedBorrow);
      const headers=[...ALL_HEADERS,'BO · ผู้ดำเนินการ','ไฟล์ BO ต้นทาง','BO ฝาก','BO ถอน','BO · เวลาทำรายการต้นทาง'];
      const scoped=chronologicalRows(group.rows,company==='3XB'&&borrowed),data=scoped.map(row=>[...allExportRow(row,complete),row.bo?.performedBy||'',row.boSource?.fileName||row.boSource?.fileId||'',hasSide(row,'bo')&&accountDisplayDirection(row)==='deposit'?row.boAmount:'',hasSide(row,'bo')&&accountDisplayDirection(row)==='withdraw'?row.boAmount:'',boTransactionSourceTime(row)]);
      const s=summarize(group.rows),footer=totalRow(headers,data,'STM/PM · ยอด');
      footer[headers.indexOf('BO · ยอด')]=s.boCents/100;footer[headers.indexOf('STM/PM · ยอด')]=s.pmCents/100;
      footer[headers.indexOf('ผลต่างยอด')]=s.diffAfterCents/100;
      footer[headers.indexOf('สถานะ Audit')]=`รวม ${group.rows.length.toLocaleString('th-TH')} รายการ`+(s.waitingBoCount?' · ยังรอ STM/PM · ยังไม่กระทบยอด':'');
      for(const direction of ['deposit','withdraw'])footer[headers.indexOf(direction==='deposit'?'BO ฝาก':'BO ถอน')]=summarize(group.rows.filter(row=>accountDisplayDirection(row)===direction)).boCents/100;
      const view={name:group.name,headers,rows:data,...exportTones(scoped,complete,ALL_HEADERS.length-1),footerRows:[footer],widths:headers.map(header=>/บัญชีบริษัท|เหตุผล|หมายเหตุ|ต้นฉบับ|สถานะ/.test(header)?38:/เวลา|อ้างอิง|ไฟล์/.test(header)?26:20)};
      sheets.push(company==='3XB'&&borrowed?borrowLayout(view):view);
    }
    const waiting=waitingStatements(coverage,company,rows);
    if(waiting.length){
      sheets.push({name:'รอ STM',headers:['บัญชี','ประเภท','จำนวน BO','ยอด BO','STM','สถานะ'],rows:waiting.map(item=>[item.label,item.direction==='deposit'?'ฝาก':'ถอน',item.rows,item.amount,'ยังไม่มีข้อมูล','รอ STM · ยังไม่กระทบ']),rowTones:waiting.map(()=> 'warning'),widths:[40,12,16,20,24,32]});
      sheets.find(sheet=>sheet.name==='สรุป').footerRows[0][8]='ยังรอ STM · ห้ามยืนยันปิดงาน';
    }
    const late=orderedRows.filter(row=>row.lateBbl);
    if(late.length)sheets.push({name:'หลักฐาน BBL ภายหลัง',headers:['บริษัท','วันที่','ไฟล์ STM','แถวต้นฉบับ','บัญชีบริษัท','ประเภท','ยอด STM','สถานะหลักฐาน','เคสเดิม','รายละเอียดต้นฉบับ'],rows:late.map(row=>[row.company,row.pmDate,row.pmSource.fileName||row.pmSource.fileId,row.pmSource.row,row.account,thaiDirection(row),row.pmAmount,row.lateBblResolved?'ผูกกับเคสเดิมที่ปิดแล้ว':'ยังไม่มีคู่ BO ที่ยืนยัน',row.case?.code||'',row.pmRaw]),widths:[12,16,50,16,24,12,18,38,22,80]});
    if(information)sheets.push(...informationSheets(information,company));
    sheets.forEach(sheet=>{sheet.headerStyle='template';});
    return sheets;
  }

  function placeBoOperator(view){
    if(view.templateSheet?.startsWith('statement:')){
      const boNames=['วัน / เวลา BO','ยอด BO','User BO','ชื่อ / User BO','เลขอ้างอิง BO','BO · ผู้ดำเนินการ','BO · รายละเอียดต้นฉบับ','BO · เวลาทำรายการต้นทาง'];
      const auditNames=['ต่างเวลา','เงื่อนไขที่จับคู่','ผลต่างยอด','สถานะ Audit'];
      const pmNames=view.headers.filter(h=>!boNames.includes(h)&&!auditNames.includes(h));
      const headers=[...pmNames,...boNames.filter(h=>view.headers.includes(h)),...auditNames.filter(h=>view.headers.includes(h))];
      const indexes=headers.map(h=>view.headers.indexOf(h));
      return {...view,headers,rows:view.rows.map(values=>indexes.map(i=>values[i]))};
    }
    const old=view.headers.indexOf('BO · ผู้ดำเนินการ');
    const anchor=view.headers.indexOf('เลขอ้างอิง BO')>=0
      ?view.headers.indexOf('เลขอ้างอิง BO'):view.headers.indexOf('BO · รายละเอียดต้นฉบับ');
    if(old<0||anchor<0||old<=anchor)return view;
    const headers=[...view.headers];headers.splice(old,1);headers.splice(anchor+1,0,'BO · ผู้ดำเนินการ');
    return {...view,headers,rows:view.rows.map(values=>{const row=[...values],operator=row.splice(old,1)[0];row.splice(anchor+1,0,operator);return row;})};
  }
  function borrowLayout(view){
    const bo=h=>h.startsWith('BO ·')||['บัญชีบริษัท / Provider','ประเภท','BO ฝาก','BO ถอน','ไฟล์ BO ต้นทาง'].includes(h);
    const headers=[...view.headers.filter(h=>h.startsWith('STM/PM')), ...['BO · เวลาทำรายการต้นทาง',...view.headers.filter(h=>bo(h)&&h!=='BO · เวลาทำรายการต้นทาง')].filter(h=>view.headers.includes(h)),...view.headers.filter(h=>!h.startsWith('STM/PM')&&!bo(h)&&h!=='สถานะ Audit'),...view.headers.filter(h=>h==='สถานะ Audit')];
    const indexes=headers.map(h=>view.headers.indexOf(h)),reorder=values=>indexes.map(i=>values[i]);
    return {...view,headers,rows:view.rows.map(reorder),...(view.footerRows?{footerRows:view.footerRows.map(reorder)}:{}),...(view.widths?{widths:reorder(view.widths)}:{}),...(view.cellTones?{cellTones:view.cellTones.map(reorder)}:{}),templateSheet:'borrow:3XB'};
  }
  function tableView(rows,company,date,complete,sheet,schema=root.MC8SheetSchema){
    const sourceTime=company==='3XB'&&sheet.startsWith('bo-account:')&&rows.some(combinedBorrow);
    const ordered=chronologicalRows(rows,sourceTime);
    if(/^(bo-account:|unassigned-pm:)/.test(sheet)){
      // Account names select the saved rows; they must not replace the rich
      // provider-specific STM/BO layout with the abbreviated account view.
      const templates=providerTemplates(schema,company,ordered);
      const names=[...new Set(ordered.map(sheetOf))];
      const template=names.length===1&&!isSourceSheet(names[0])?templates.find(t=>t.name===names[0]):null;
      if(template)return {headers:[...template.headers,...AUDIT_HEADERS],rows:ordered.map(row=>providerExportRow(template,row,complete)),templateSheet:template.name};
      if(ordered.length&&ordered.every(isStatement)){
        const headers=[...STATEMENT_HEADERS,'BO · ผู้ดำเนินการ','STM/PM · รายละเอียดต้นฉบับ','BO · รายละเอียดต้นฉบับ','STM/PM · สถานะต้นทาง','BO · เวลาทำรายการต้นทาง'];
        return placeBoOperator({headers,rows:ordered.map((row,index)=>[...statementExportRow(row,index,company,date,complete),row.bo?.performedBy||'',row.pmDisplayRaw||row.pmRaw||row.pm?.description||row.pm?.note||'',row.boRaw||row.bo?.note||'',row.pm?.status||'',row.boTransactionTime||'']),templateSheet:'statement:account'});
      }
      const borrowed=ordered.some(combinedBorrow);
      const headers=[...ALL_HEADERS,'BO · ผู้ดำเนินการ',...(borrowed?['BO ฝาก','BO ถอน','BO · เวลาทำรายการต้นทาง']:[])];
      const view=placeBoOperator({headers,rows:ordered.map(row=>[...allExportRow(row,complete),row.bo?.performedBy||'',...(borrowed?[row.direction==='deposit'?numeric(row.boAmount):'',row.direction==='withdraw'?numeric(row.boAmount):'',row.boTransactionTime||'']:[])])});
      return sourceTime?borrowLayout(view):view;
    }
    if(sheet.startsWith('statement:'))return {headers:[...STATEMENT_HEADERS],rows:ordered.map((row,index)=>statementExportRow(row,index,company,date,complete))};
    if(SHEETS.includes(sheet)){
      const template=providerTemplates(schema,company,rows).find(item=>item.name===sheet);
      if(!template)throw new Error(`ไม่พบหัวตาราง ${sheet}`);
      return {headers:[...template.headers,...AUDIT_HEADERS],rows:ordered.map(row=>providerExportRow(template,row,complete))};
    }
    return {headers:[...ALL_HEADERS],rows:ordered.map(row=>allExportRow(row,complete))};
  }
  function headerTone(header,index,headers,sheet){
    if(header===null||header===undefined||header==='')return 'gap';
    if(sheet==='borrow:3XB')return header.startsWith('STM/PM')?'pm':header.startsWith('BO ·')||['บัญชีบริษัท / Provider','ประเภท','BO ฝาก','BO ถอน','ไฟล์ BO ต้นทาง'].includes(header)?'bo':'';
    if(sheet==='all'||/^(bo-account:|unassigned-pm:)/.test(sheet))return header.startsWith('STM/PM')?'pm':header.startsWith('BO ·')?'bo':'';
    if(sheet.startsWith('statement:'))return /BO/.test(header)?'bo':/ต่างเวลา|เงื่อนไขที่จับคู่|ผลต่างยอด|สถานะ Audit/.test(header)?'':'pm';
    if(SHEETS.includes(sheet)){
      const boStart=headers.indexOf('รหัส')>=0?headers.indexOf('รหัส'):headers.indexOf('เวลา'),auditStart=headers.length-AUDIT_HEADERS.length;
      if(index<boStart)return 'pm';
      if(index<auditStart)return 'bo';
    }
    return '';
  }
  function renderCell(value,header=''){
    if(typeof value!=='number'||!Number.isFinite(value))return String(value??'');
    return /amount|ยอด|จำนวน|fee|realAmount|transferredAmount|ผลต่าง/i.test(String(header||''))?money(value):value.toLocaleString('en-US');
  }
  function letter(index){let label='';for(let n=index+1;n>0;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;return label;}
  function providerHeader(headers,sheet,visible=headers.map((_,index)=>index),columnFilters={},sort={index:-1,direction:''},filterOptions={}){
    const heading=(header,index)=>{
      const options=filterOptions[index]||[],rule=columnFilters[index],selected=new Set(Array.isArray(rule?.values)?rule.values.map(String):options.map(String)),active=!!rule;
      const values=options.map(value=>{const key=String(value??''),label=key===''?'(ว่าง)':renderCell(value,header);return `<label data-excel-value-label><input type="checkbox" data-live-filter-value value="${esc(key)}" ${selected.has(key)?'checked':''}> <span title="${esc(label)}">${esc(label)}</span></label>`;}).join('');
      return `<details class="mc8-excel-filter ${active?'active':''}" data-live-filter-menu="${index}"><summary>${esc(header)||' '}<span>${sort.index===index?(sort.direction==='desc'?'↓':'↑'):active?'●':'▼'}</span></summary><div class="mc8-excel-menu"><b>${letter(index)} · ${esc(header||'คอลัมน์ว่าง')}</b><button type="button" data-live-sort-dir="asc" data-column-index="${index}">เรียงน้อย → มาก</button><button type="button" data-live-sort-dir="desc" data-column-index="${index}">เรียงมาก → น้อย</button><input type="search" data-live-value-search placeholder="ค้นหาในคอลัมน์นี้" aria-label="ค้นหาค่าใน ${esc(header||letter(index))}"><div class="mc8-excel-select-actions"><button type="button" data-live-values-all>เลือกทั้งหมด</button><button type="button" data-live-values-none>ไม่เลือกทั้งหมด</button></div><div class="mc8-excel-values">${values||'<span>ไม่มีค่าในคอลัมน์นี้</span>'}</div><div class="mc8-excel-actions"><button type="button" data-live-filter-clear="${index}">ล้างตัวกรอง</button><button type="button" class="primary" data-live-filter-apply="${index}">ตกลง</button></div></div></details>`;
    };
    if(sheet.startsWith('statement:')||sheet==='borrow:3XB'){
      const groups=[['pm','STM / ธนาคาร'],['bo','BO / ระบบ'],['','ผลเทียบ / Audit']];
      return `<tr>${groups.map(([tone,label])=>{const count=visible.filter(index=>headerTone(headers[index],index,headers,sheet)===tone).length;return count?`<th class="${tone}" colspan="${count}">${label}</th>`:'';}).join('')}</tr><tr>${visible.map(index=>`<th class="${headerTone(headers[index],index,headers,sheet)}">${heading(headers[index],index)}</th>`).join('')}</tr>`;
    }
    if(!SHEETS.includes(sheet)){
      const groups=[['pm','STM / PM'],['bo','BO / ระบบ'],['','ผล Audit']];
      return `<tr>${groups.map(([tone,label])=>{const count=visible.filter(index=>headerTone(headers[index],index,headers,sheet)===tone).length;return count?`<th class="${tone}" colspan="${count}">${label}</th>`:'';}).join('')}</tr><tr>${visible.map(index=>`<th class="${headerTone(headers[index],index,headers,sheet)}">${heading(headers[index],index)}</th>`).join('')}</tr>`;
    }
    const boStart=headers.indexOf('รหัส')>=0?headers.indexOf('รหัส'):headers.indexOf('เวลา'),auditStart=headers.length-AUDIT_HEADERS.length;
    const pmEnd=headers.slice(0,boStart).findLastIndex(value=>!!value),gap=Math.max(0,boStart-pmEnd-1);
    const groups=[['pm','STM / PM',index=>index<=pmEnd],['gap','',index=>index>pmEnd&&index<boStart],['bo','BO / ระบบ',index=>index>=boStart&&index<auditStart],['','ผลตรวจ / Audit',index=>index>=auditStart]];
    return `<tr><th class="mc8-rownum">ฝั่ง</th>${groups.map(([tone,label,test])=>{const count=visible.filter(test).length;return count?`<th class="${tone}" colspan="${count}">${label}</th>`:'';}).join('')}</tr>
      <tr><th class="mc8-rownum">คอลัมน์</th>${visible.map(index=>`<th class="${headerTone(headers[index],index,headers,sheet)}">${letter(index)}</th>`).join('')}</tr>
      <tr><th class="mc8-rownum">1</th>${visible.map(index=>`<th class="${headerTone(headers[index],index,headers,sheet)}">${heading(headers[index],index)}</th>`).join('')}</tr>`;
  }
  function providerFooter(headers,rows,sheet,visible=headers.map((_,index)=>index),financialSummary=null){
    if(sheet==='summary')return '';
    const amountHeader=pmAmountHeader(headers,sheet),values=totalRow(headers,rows,amountHeader),rowNumber=SHEETS.includes(sheet)?'<th class="mc8-rownum">รวม</th>':'';
    // Use the exact filtered source summary used by the box, not rendered row
    // status text (a closed waiting BO still has no matching STM).
    const diffIndex=headers.indexOf('ผลต่างยอด');
    if(financialSummary&&diffIndex>=0)values[diffIndex]=financialSummary.diffAfterCents/100;
    return `<tfoot><tr>${rowNumber}${visible.map(index=>{const totalColumn=[amountHeader,'ยอด BO','BO · ยอด','จำนวน','ยอดเงิน','ผลต่างยอด'].includes(headers[index]);return `<td class="${headerTone(headers[index],index,headers,sheet)} ${totalColumn?'mc8-total-value':''}" title="${esc(headers[index]===amountHeader?`ผลรวม ${amountHeader}`:'')}">${esc(renderCell(values[index],headers[index]))}</td>`;}).join('')}</tr></tfoot>`;
  }

  function columnMatch(value,rule){
    if(rule&&typeof rule==='object')return !Array.isArray(rule.values)||rule.values.map(String).includes(String(value??''));
    const q=String(rule||'').trim().toLocaleLowerCase('th-TH');
    if(!q)return true;
    return String(value??'').toLocaleLowerCase('th-TH').includes(q);
  }
  function compareCells(a,b){
    const an=Number(String(a??'').replace(/,/g,'')),bn=Number(String(b??'').replace(/,/g,''));
    if(Number.isFinite(an)&&Number.isFinite(bn))return an-bn;
    return String(a??'').localeCompare(String(b??''),'th',{numeric:true,sensitivity:'base'});
  }
  function filterAndSortEntries(entries,columnFilters={},sort={index:-1,direction:''}){
    const filtered=entries.filter(entry=>Object.entries(columnFilters).every(([index,query])=>columnMatch(entry.values[Number(index)],query)));
    if(Number.isInteger(sort.index)&&sort.index>=0&&sort.direction){
      const direction=sort.direction==='desc'?-1:1;
      filtered.sort((a,b)=>direction*compareCells(a.values[sort.index],b.values[sort.index]));
    }
    return filtered;
  }

  function resultComplete(data){
    const evidence=Array.isArray(data?.run?.summary?.match_evidence)?data.run.summary.match_evidence.length:0;
    return !!data?.complete&&['completed','needs_review'].includes(data?.run?.resultStatus||data?.run?.jobStatus)
      &&evidence>=Number(data?.run?.matched||0);
  }
  function mount(container,opts){
    const token={};slots.set(container,token);const alive=()=>slots.get(container)===token&&(opts.isActive?.()??true);
    const companies=(opts.companies||COMPANIES).filter(c=>COMPANIES.includes(c));
    let company=companies.includes(opts.company)?opts.company:(companies.includes(remembered.company)?remembered.company:companies[0]||'MC8');
    let date=opts.date||remembered.date||'2026-09-16',pm='all',direction='all',status='all',sheet='summary',page=0,data=null,files=[],holdScopes=[],holdLoading=false,holdError='',loading=false,auxLoading=false,error='',fileError='',generation=0,fullscreen=false,wrapText=false,caseReceipt='';
    const columnFilters={},sortBySheet={},creatingCases=new Set();
    const viewKey=()=>`${company}|${date}`;
    const restoreView=()=>{
      const saved=viewStates.get(viewKey());
      sheet=saved?.sheet||'summary';pm=saved?.pm||'all';direction=saved?.direction||'all';status=saved?.status||'all';
      for(const key of Object.keys(columnFilters))delete columnFilters[key];
      for(const key of Object.keys(sortBySheet))delete sortBySheet[key];
      Object.assign(columnFilters,structuredClone(saved?.columnFilters||{}));
      Object.assign(sortBySheet,structuredClone(saved?.sortBySheet||{}));
    };
    const rememberView=()=>viewStates.set(viewKey(),{sheet,pm,direction,status,columnFilters:structuredClone(columnFilters),sortBySheet:structuredClone(sortBySheet)});
    restoreView();
    let hiddenBySheet={};
    try{hiddenBySheet=JSON.parse(root.localStorage?.getItem('audit-live-hidden-columns-v1')||'{}')||{};}catch(_){hiddenBySheet={};}
    const hiddenSet=()=>new Set(Array.isArray(hiddenBySheet[sheet])?hiddenBySheet[sheet]:[]);
    const saveHidden=()=>{try{root.localStorage?.setItem('audit-live-hidden-columns-v1',JSON.stringify(hiddenBySheet));}catch(_){/* private browsing or tests */}};
    const labels={matched:'ระบบจับคู่แล้ว',waiting_source:'อ่าน BO แล้ว · รอ STM/PM',advisory:'แจ้งข้อมูล · ไม่ต้องยืนยัน',pending_next_day:'ค้างรอข้อมูลข้ามวัน',review:'รอตรวจ / ชี้แจง',closed:'ปิดเคสแล้ว'};
    function isComplete(all){
      return resultComplete(data);
    }
    function draw(){
      if(!alive())return;
      // Keep source identity, displayed values, tone and action in one order.
      const all=data?rowsOf(data,company):[],accountGroups=accountReviewGroups(all);
      const excludedAccountRows=all.filter(isExcludedAccountSheetRow);
      const infoSheets=informationSheets(data?.xbInformation,company),infoSheet=infoSheets.find(s=>'xb-info:'+s.name===sheet);
      if(data&&sheet!=='all'&&sheet!=='summary'&&!infoSheet&&!accountGroups.some(group=>group.key===sheet))sheet='summary';
      rememberView();
      const filtered=infoSheet?[]:filter(all,pm,direction,status,sheet);
      const baseShown=infoSheet?infoSheet.rows.map((values,index)=>({key:'info-'+index,kind:'information',values})):chronologicalRows(filtered,company==='3XB'&&sheet.startsWith('bo-account:')&&filtered.some(combinedBorrow)),providerNames=providerSheets(company,all),statementSets=statementGroups(all,company);
      const waitingSources=new Set(all.filter(row=>row.waiting&&!row.case).map(row=>`${row.boSource?.fileId}|${row.boSource?.row}`));
      // A placeholder is not an account awaiting bank evidence (e.g. affiliate credit).
      const caseRowsToCreate=(data?.sourceBo||[]).filter(row=>waitingSources.has(`${row.boSource.fileId}|${row.boSource.row}`)&&numeric(row.systemAmount)>0&&!/^(?:\s*[-—–]\s*|\s*ไม่ระบุ(?:บัญชี)?\s*|\s*ไม่มีข้อมูล\s*)$/.test(String(row.account||'')));
      const lateInfo=lateBblDisplay?.evidence(data,company)||{files:[],records:[],error:''},lateError=lateInfo.error;
      const complete=!!data?.run&&isComplete(all)&&!lateError,bySheet=summaries(all,providerNames),supported=all;
      const waiting=waitingStatements(data?.run?.summary?.bo_first,company,all);
      const evidence=Array.isArray(data?.run?.summary?.match_evidence)?data.run.summary.match_evidence.length:0,other=all.filter(r=>sheetOf(r)==='OTHER'&&!isStatement(r));
      const rawView=infoSheet|| (sheet==='summary'?{headers:[],rows:[]}:tableView(baseShown,company,date,complete,sheet,root.MC8SheetSchema)),rules=columnFilters[sheet]||{},sort=sortBySheet[sheet]||{index:-1,direction:''};
      const layoutSheet=rawView.templateSheet||sheet;
      const entries=filterAndSortEntries(baseShown.map((source,index)=>({source,values:rawView.rows[index]||[]})),rules,sort),shown=entries.map(entry=>entry.source);
      page=0;
      const pageEntries=entries,pageRows=shown,view={headers:rawView.headers,rows:entries.map(entry=>entry.values)},fullView=view;
      const hidden=hiddenSet(),visible=view.headers.map((_,index)=>index).filter(index=>!hidden.has(index));
      const filterOptions=Object.fromEntries(view.headers.map((_,index)=>[index,[...new Map(rawView.rows.map(row=>[String(row[index]??''),row[index]??''])).values()].sort(compareCells)]));
      const scope=summarize(shown);
      if(infoSheet)scope.informationCount=shown.length;
      const viewTabs=[['all','ข้อมูลทั้งหมด'],['summary','สรุป'],...accountGroups.map(group=>[group.key,group.label]),...infoSheets.map(s=>['xb-info:'+s.name,s.name+' · ข้อมูลประกอบ ไม่เป็นเคส'])];
      const columnTools=sheet==='summary'?'':`<div class="mc8-table-tools"><button type="button" id="mc8-live-fullscreen">${fullscreen?'ออกจากเต็มจอ':'ดูตารางเต็มจอ'}</button><button type="button" id="mc8-live-wrap-text" aria-pressed="${wrapText}">${wrapText?'ย่อข้อความ':'แสดงข้อความทั้งหมด'}</button><details class="mc8-column-picker"><summary>เลือกคอลัมน์ (${visible.length}/${view.headers.length})</summary><div><p>ติ๊กเพื่อแสดงคอลัมน์ เหมือน Hide / Unhide ใน Excel</p><button type="button" id="mc8-live-show-columns">แสดงทั้งหมด</button>${view.headers.map((header,index)=>`<label><input type="checkbox" data-live-column="${index}" ${hidden.has(index)?'':'checked'} ${!hidden.has(index)&&visible.length===1?'disabled':''}> ${letter(index)} · ${esc(header||'คอลัมน์ว่าง')}</label>`).join('')}</div></details>${Object.values(rules).filter(Boolean).length?`<button type="button" id="mc8-live-clear-columns">ล้างฟิลเตอร์ทั้งหมด (${Object.values(rules).filter(Boolean).length})</button>`:''}<span>กดข้อความยาวเพื่อขยายเฉพาะช่อง · กด ▼ ที่หัวคอลัมน์เพื่อกรองและเรียง</span></div>`;
      container.innerHTML=`<section class="mc8-workbook ${fullscreen?'mc8-fullscreen':''} ${wrapText?'mc8-wrap-text':''}" tabindex="-1"><header class="mc8-intro"><div><h2>เอกสารกระทบยอด · ${esc(company)}</h2><p>เลือกชื่อบัญชีตาม BO · เทียบ STM/PM และ BO ในหน้าเดียว · ผลจับคู่เดิมไม่เปลี่ยน · Excel ใช้ชื่อบัญชีตาม BO เช่นเดียวกับหน้านี้</p></div><span class="mc8-pending">${esc(date)}</span></header>
        <p class="mc8-note">อ่านผลรอบงานที่บันทึกไว้เท่านั้น · ไม่รันกติกาใหม่ ไม่ปิดเคส และไม่นำไฟล์ตัวอย่างมาแทนข้อมูลจริง</p>
        <div class="mc8-filters"><label>บริษัท<select id="mc8-live-company" ${loading?'disabled':''}>${companies.map(c=>`<option value="${c}" ${company===c?'selected':''}>${c}</option>`).join('')}</select></label><label>วันที่ตรวจ<input type="date" id="mc8-live-date" value="${esc(date)}" ${loading?'disabled':''}></label><button id="mc8-live-load" ${loading?'disabled':''}>${loading?'กำลังโหลด…':'โหลดข้อมูลจริง'}</button>${data?.run?`<button id="mc8-live-export" ${auxLoading||lateError?'disabled':''}>${auxLoading?'กำลังเตรียม Excel…':'ออก Excel ตามแบบ Audit'}</button>`:''}${company==='MC8'?'<button id="mc8-local-view">เทียบไฟล์ Excel ต้นแบบ MC8</button>':''}</div>
        ${opts.onNextCaseQueue?'<p><button type="button" id="mc8-live-next-cases">ดูคิวเคสถัดไป (อ่านอย่างเดียว)</button></p>':''}
        ${error?`<p role="alert">${esc(error)}</p>`:''}\n        ${data?.run&&auxLoading?'<p role="status" class="mc8-source-note"><b>แสดงผลหลักแล้ว</b> · กำลังเติมไฟล์ต้นทางและชื่อผู้ดำเนินการจาก BO เบื้องหลัง</p>':''}
        ${!data?.primaryResult&&data?.run?.id&&opts.registerBoSourceCases&&caseRowsToCreate.length?`<button type="button" id="mc8-create-bo-cases">เปิดเคส BO รอหลักฐาน (${caseRowsToCreate.length})</button><p>เปิดเฉพาะ BO ที่ยังไม่มีคู่หรือเคส · ไม่บันทึกเป็นความเสียหายและไม่เปลี่ยนสถานะกระทบยอด</p>`:''}
        ${!data?.primaryResult&&data?.run?.id&&opts.exportBoWaitingCases&&caseRowsToCreate.length?`<button type="button" id="mc8-export-bo-cases">ส่งออก BO รอหลักฐาน (${caseRowsToCreate.length})</button><p>ส่งออกข้อมูลต้นทางเพื่อสร้างผ่าน Worker ที่มีสิทธิ์เดิม · ไม่สร้างเคสจากบัญชีเว็บและไม่เปลี่ยน RLS</p>`:''}
        ${caseReceipt?`<p role="status">${esc(caseReceipt)}</p>`:''}
        ${data?.run&&holdLoading?'<p role="status">กำลังตรวจทะเบียนพักบัญชี…</p>':''}
        ${data?.run&&holdError?`<p role="alert">ยังโหลดเหตุผลพักบัญชีไม่ได้: ${esc(holdError)} · กรุณาโหลดใหม่ก่อนสรุปบัญชีที่พักตรวจ</p>`:''}
        ${data?.primaryUnavailable?`<section class="primary-result-note"><strong>ผลหลักรันมือยังเก็บอยู่ ต้องตรวจสถานะก่อนแสดงผล</strong><p>${esc(data.primaryError)}</p>${opts.onRestorePrimary?'<button id="mc8-restore-primary">ตรวจคืนผลหลักเดิมที่ยืนยันแล้ว</button>':''}</section>`:''}
        ${lateError?`<p role="alert">ยังโหลดหลักฐาน BBL ภายหลังไม่ครบ: ${esc(lateError)} · ห้ามตีความช่องว่างเป็นยอดศูนย์ กรุณาโหลดใหม่ก่อนออก Excel</p>`:''}
        ${lateInfo.records.length?`<section class="mc8-summary mc8-note" role="status"><h3>ได้รับ BBL ภายหลังแล้ว</h3><p>แสดงหลักฐาน ${lateInfo.records.length} รายการ · ผูกกับเคสเดิมที่ปิดแล้ว ${all.filter(r=>r.lateBblResolved).length} รายการ · ยังไม่มีคู่ BO ที่ยืนยัน ${all.filter(r=>r.lateBblUnpaired).length} รายการ</p><p>ผลหลักเดิมคงเดิม · แถวที่ยังไม่มีคู่แสดงแยก ไม่ถือว่าจับคู่แล้ว และไม่สร้างเคสใหม่</p></section>`:''}
        ${waitingStatementPanel(waiting)}
        ${root.AccountRecheck?.reportPanel(data?.confirmedRechecks||[])||''}
${data?.primaryResult?`<section class="primary-result-note"><strong>ใช้ผลตรวจมือเป็นผลหลักแล้ว</strong>${root.ManualPrimary.noticeInfo(data.primaryResult)}<p>${data.caseHistoryDeferred?'ประวัติเคสเดิมยังไม่โหลดในหน้านี้ เพื่อให้ผลหลักขนาดใหญ่แสดงได้ · ข้อมูลเดิมยังอยู่ครบ':`เคสเดิม ${(data.caseHistory||[]).length} เคส — คงสถานะเดิมทุกเคส`}</p>${!data.primaryResult.case_set&&opts.onNewCaseSet?`<button id="mc8-new-primary-cases">ทบทวนสร้างเคสชุดใหม่จากผลหลักนี้</button>`:''}${data.caseHistoryDeferred?'':`<details><summary>ประวัติเคสเดิม — ไม่รวมยอดซ้ำในผลหลักใหม่</summary>${(data.caseHistory||[]).map(e=>`<p>${esc(displayedCaseCode(e,company,date))} · ${esc(e.status)} · ${esc(e.account)} <button data-live-case="${esc(e.id)}">ดูเคสเดิม</button></p>`).join('')}</details>`}</section>`:''}
        ${data?.waitingHistoryError?'<p role="alert">แสดงผลกระทบยอดหลักแล้ว แต่ประวัติเคส BO รอ STM บางส่วนยังโหลดไม่ได้ · ไม่กระทบจำนวนคู่หรือยอดของผลหลัก</p>':''}
        ${data?.recheckReportError?'<p role="alert">ยังโหลดรายงานตรวจซ้ำเพิ่มเติมไม่ได้ · ผลรอบบริษัทด้านล่างยังเป็นผลเดิม</p>':''}
        ${data?.run?`<p>วันที่ผลที่โหลด: <strong>${esc(date)}</strong> · Run: ${esc(data.run.id)} · สถานะงาน: ${data.run.retainedCompletedResult?'ผลเดิมจบแล้ว · พักรันซ้ำ':esc(data.run.jobStatus)}</p>${data.run.retainedCompletedResult?'<p role="status">พักเฉพาะบอทรันซ้ำ · ใช้ผลเดิมที่จบแล้วดำเนินเคสตามสิทธิ์ปกติ ไฟล์ที่มาเพิ่มยังไม่รวมในผลนี้ · เคสรอ STM/PM หรือหลักฐานขาดจริงยังคงต้องตรวจ</p>':''}${data.run.retainedResultError?'<p role="alert">ยังตรวจสถานะพักรันและผลเดิมไม่สำเร็จ กรุณาโหลดใหม่ · ไม่ถือว่าผลครบ</p>':''}<p>ระบบรายงานจับคู่ ${esc(data.run.matched??'ไม่ระบุ')} คู่ · มีหลักฐานคู่ ${evidence} คู่ · ผลรอบใหม่ต้องตรวจ ${esc(data.run.exception_count??'ไม่ระบุ')} เคส</p>${!complete?'<p role="alert" class="mc8-warning">โหลดผลหรือหลักฐานคู่ไม่ครบ · ห้ามใช้ยอดนี้ยืนยันปิดงาน</p>':'<p role="status">โหลดผลรอบงานและหลักฐานคู่ครบแล้ว · ไม่ได้หมายความว่าปิดเคสทั้งหมด</p>'}${all.some(row=>row.waiting)?`<p role="status">${esc(waitingCaseNotice(all))}</p>`:''}
        <section class="mc8-summary" id="mc8-live-summary"><h3>สรุปยอดแยกตามบัญชี BO</h3><div class="mc8-summary-scroll"><table><thead><tr><th>บัญชี</th><th>STM / PM<br>รายการ / ยอด</th><th>BO<br>รายการ / ยอด</th><th>จับคู่แล้ว</th><th>ไม่จับคู่ PM</th><th>ไม่จับคู่ BO</th><th>ข้ามวัน</th><th>ซ้ำ / กำกวม</th><th>ต่างก่อนข้ามวัน</th><th>ต่างหลังข้ามวัน</th><th>สถานะ</th></tr></thead><tbody>${accountGroups.map(group=>summaryRow(group.label,summarize(group.rows),complete,group.key,holdForAccount(holdScopes,company,date,group.account),group.labelHint)).join('')}</tbody>${summaryFooter(supported,complete,accountGroups.length)}</table></div><p>จำนวนและยอดคั่นด้วย / · แถวรวมไม่นับซ้ำ${excludedAccountRows.length?` · ไม่สร้างชีตบัญชีว่าง - ฝาก (${excludedAccountRows.length} รายการ) · แถวรวมยังคงยอดต้นทางเดิม รวมรายการที่ไม่สร้างชีต · ตรวจย้อนหลังได้ในข้อมูลทั้งหมด`:' · รายการที่ระบุบัญชี BO ไม่ได้ยังแสดงแยกไว้ ไม่ซ่อนหลักฐาน'}</p></section>
        <div class="mc8-tabs" role="tablist" aria-label="หน้า Audit">${viewTabs.map(([value,label])=>`<button type="button" role="tab" aria-selected="${sheet===value}" data-live-sheet="${esc(value)}">${esc(label)}<small>${value==='all'?'ทุกสถานะ':value==='summary'?'ภาพรวม':value.startsWith('xb-info:')?'ไม่เข้ากระทบยอด':value.startsWith('bo-account:')?'STM/PM ↔ BO':'STM/PM รอ BO'}</small></button>`).join('')}</div>
        <div class="mc8-filters"><label>PM<select id="mc8-live-pm"><option value="all">ทุก PM</option>${[...new Set(all.map(r=>r.account))].sort().map(a=>`<option ${pm===a?'selected':''} value="${esc(a)}">${esc(a)}</option>`).join('')}</select></label><label>ประเภท<select id="mc8-live-direction">${[['all','ฝากและถอน'],['deposit','ฝาก'],['withdraw','ถอน']].map(([v,t])=>`<option value="${v}" ${direction===v?'selected':''}>${t}</option>`).join('')}</select></label><label>ผลตรวจ<select id="mc8-live-status">${[['all','ทั้งหมด'],...Object.entries(labels)].map(([v,t])=>`<option value="${v}" ${status===v?'selected':''}>${t}</option>`).join('')}</select></label></div>${rulePanel(company)}${columnTools}
        ${sheet==='summary'?`<p class="mc8-summary-focus">หน้าสรุปแสดงจำนวนและยอดของ ${accountGroups.length} หน้ารายละเอียด พร้อมแถวรวมท้ายตารางด้านบน</p>`:`${holdNotice(holdForAccount(holdScopes,company,date,accountGroups.find(group=>group.key===sheet)?.account))}${SHEETS.includes(layoutSheet)?'<p class="mc8-source-note"><b>ที่มาของข้อความ:</b> ช่อง “หมายเหตุ/โน้ต” อ่านจากช่องหมายเหตุในไฟล์ BO ต้นทาง ไม่ใช่ Note ที่ Audit พิมพ์เพิ่ม หากเป็น Sapan/Spean ระบบจะแสดงเฉพาะรหัส 6aa… ที่ใช้จับคู่ ส่วน “เงื่อนไขที่จับคู่” และ “หมายเหตุ Audit” เป็นข้อมูลที่ระบบ/Audit แยกเก็บคนละคอลัมน์</p>':''}<p role="status">แสดงครบ ${shown.length} จาก ${baseShown.length} แถวในหน้าเดียว · เลื่อนในตารางได้ทั้งแนวตั้งและแนวนอน · ยอดรวมท้ายตารางคำนวณตามตัวกรองปัจจุบัน</p><div class="mc8-scroll" tabindex="0" aria-label="ตาราง ${esc(sheet==='all'?'ข้อมูลทั้งหมด':accountGroups.find(group=>group.key===sheet)?.label||sheet)}"><table class="mc8-grid"><thead>${providerHeader(view.headers,layoutSheet,visible,rules,sort,filterOptions)}</thead><tbody>${view.rows.map((values,rowIndex)=>{const source=pageRows[rowIndex],activeHold=source.waiting&&source.case?.status!=='closed'?holdForAccount(holdScopes,company,date,source.account):null,rowStatus=activeHold?'พักตรวจ / รอ STM · บัญชีถูกระงับ':auditStatus(source,complete),tone=activeHold?'warning':toneOf(rowStatus),rowNumber=rowIndex+2;return `<tr class="mc8-${tone}">${SHEETS.includes(layoutSheet)?`<th scope="row" class="mc8-rownum">${rowNumber}</th>`:''}${visible.map(index=>{const displayed=activeHold&&view.headers[index]==='สถานะ Audit'?rowStatus:renderCell(values[index],view.headers[index]),longText=displayed.length>28;return `<td class="${headerTone(view.headers[index],index,view.headers,layoutSheet)} ${longText?'mc8-long-text':''}" title="${esc(displayed)}" ${longText?'data-live-text-cell tabindex="0" role="button" aria-expanded="false"':''}>${esc(displayed)||'—'}${index===visible[visible.length-1]?' '+caseControl(source,complete,activeHold,!!opts.openBorrowedWaitingCase&&!!opts.onCase&&!auxLoading&&source.boDate===date,creatingCases.has(waitingCaseKey(source))):''}</td>`;}).join('')}</tr>`;}).join('')||`<tr><td colspan="${visible.length+(SHEETS.includes(layoutSheet)?1:0)}">ไม่พบรายการตามตัวกรองคอลัมน์</td></tr>`}</tbody>${providerFooter(fullView.headers,fullView.rows,layoutSheet,visible,scope)}</table></div>${totalsPanel(sheet==='all'?'ข้อมูลทั้งหมด':accountGroups.find(group=>group.key===sheet)?.label||sheet,scope,complete,pmAmountHeader(fullView.headers,layoutSheet))}`}
        <details><summary>ไฟล์ต้นทางของผลรอบนี้ (${files.length})</summary>${fileError?`<p role="alert">${esc(fileError)}</p>`:''}<ul>${files.map(f=>`<li>${esc(f.file_name)} · ${esc(f.kind)} ${opts.onFile?`<button data-live-file="${esc(f.id)}">ดูไฟล์ต้นทาง</button>`:''}</li>`).join('')}</ul></details>`:!loading&&!error?`<p>ยังไม่มีผลกระทบยอดที่อ่านได้ของ ${esc(company)} ในวันที่เลือก</p>`:''}</section>`;
      container.querySelector('#mc8-live-company').onchange=e=>{company=e.target.value;remembered.company=company;opts.onCompany?.(company);sheet='summary';pm='all';load();};
      const nextQueue=container.querySelector('#mc8-live-next-cases');if(nextQueue)nextQueue.onclick=async()=>{nextQueue.disabled=true;try{await opts.onNextCaseQueue({company,date});}catch(error){opts.onCaseError?.(error,null,company);}finally{if(document.body?.contains?.(nextQueue))nextQueue.disabled=false;}};
      container.querySelector('#mc8-live-load').onclick=()=>{const v=container.querySelector('#mc8-live-date').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(v)){error='กรุณาเลือกวันที่';draw();return;}date=v;remembered.date=v;opts.onDate?.(date);load();};
      const restorePrimary=container.querySelector('#mc8-restore-primary');if(restorePrimary)restorePrimary.onclick=async()=>{
        restorePrimary.disabled=true;
        try{await opts.onRestorePrimary(data.primaryUnavailable.id,()=>load({preserveView:true}));}
        catch(e){error=e.message;draw();}
        finally{if(restorePrimary.isConnected)restorePrimary.disabled=false;}
      };
      const local=container.querySelector('#mc8-local-view');if(local)local.onclick=()=>{slots.delete(container);opts.onLocal?.();};
      if(!data?.run)return;
      if(opts.onRecheck&&data.complete){
        const accounts=[...new Set([
          ...(data.run.summary?.match_evidence||[]).map(r=>r.account),
          ...(data.cases||[]).map(r=>r.account),
          ...(data.run.summary?.bo_first?.required||[]).map(r=>r.identity),
        ].filter(value=>value&&String(value).toUpperCase()!=='UNKNOWN'))];
        const button=document.createElement('button');button.type='button';button.textContent='ตรวจซ้ำ / กระทบยอดเฉพาะบัญชี';
        button.disabled=!accounts.length;button.onclick=()=>opts.onRecheck({company,date,accounts,onPrimaryReady:()=>load({preserveView:true})});
        container.querySelector('.mc8-filters').appendChild(button);
        if(opts.onManageFiles){const manage=document.createElement('button');manage.type='button';manage.textContent='เลือกไฟล์ / แก้ข้อมูล / พักรัน';manage.onclick=()=>opts.onManageFiles({company,date,accounts});container.querySelector('.mc8-filters').appendChild(manage);}
      }
      const fullscreenButton=container.querySelector('#mc8-live-fullscreen');if(fullscreenButton)fullscreenButton.onclick=()=>{fullscreen=!fullscreen;draw();if(fullscreen)container.querySelector('.mc8-workbook')?.focus();};
      const wrapButton=container.querySelector('#mc8-live-wrap-text');if(wrapButton)wrapButton.onclick=()=>{wrapText=!wrapText;draw();};
      const showColumns=container.querySelector('#mc8-live-show-columns');if(showColumns)showColumns.onclick=()=>{hiddenBySheet[sheet]=[];saveHidden();draw();};
      const clearColumns=container.querySelector('#mc8-live-clear-columns');if(clearColumns)clearColumns.onclick=()=>{columnFilters[sheet]={};page=0;draw();};
      container.querySelectorAll('[data-live-column]').forEach(input=>input.onchange=()=>{const next=hiddenSet(),index=Number(input.dataset.liveColumn);input.checked?next.delete(index):next.add(index);hiddenBySheet[sheet]=[...next];saveHidden();draw();});
      container.querySelectorAll('[data-live-filter-menu]').forEach(menu=>menu.ontoggle=()=>{if(menu.open)container.querySelectorAll('[data-live-filter-menu][open]').forEach(other=>{if(other!==menu)other.open=false;});});
      container.querySelectorAll('[data-live-value-search]').forEach(input=>input.oninput=()=>{const q=input.value.trim().toLocaleLowerCase('th-TH'),menu=input.closest('.mc8-excel-menu');menu.querySelectorAll('[data-excel-value-label]').forEach(label=>label.hidden=q&&!label.textContent.toLocaleLowerCase('th-TH').includes(q));});
      container.querySelectorAll('[data-live-values-all],[data-live-values-none]').forEach(button=>button.onclick=()=>{const check=button.hasAttribute('data-live-values-all'),menu=button.closest('.mc8-excel-menu');menu.querySelectorAll('[data-excel-value-label]:not([hidden]) input').forEach(input=>input.checked=check);});
      container.querySelectorAll('[data-live-sort-dir]').forEach(button=>button.onclick=()=>{sortBySheet[sheet]={index:Number(button.dataset.columnIndex),direction:button.dataset.liveSortDir};page=0;draw();});
      container.querySelectorAll('[data-live-filter-apply]').forEach(button=>button.onclick=()=>{const index=Number(button.dataset.liveFilterApply),menu=button.closest('.mc8-excel-menu'),selected=[...menu.querySelectorAll('[data-live-filter-value]:checked')].map(input=>input.value),allValues=(filterOptions[index]||[]).map(value=>String(value??''));columnFilters[sheet]=columnFilters[sheet]||{};if(selected.length===allValues.length)delete columnFilters[sheet][index];else columnFilters[sheet][index]={values:selected};page=0;draw();});
      container.querySelectorAll('[data-live-filter-clear]').forEach(button=>button.onclick=()=>{columnFilters[sheet]=columnFilters[sheet]||{};delete columnFilters[sheet][button.dataset.liveFilterClear];page=0;draw();});
      container.querySelectorAll('[data-live-text-cell]').forEach(cell=>{const toggle=event=>{if(event?.target?.closest?.('button'))return;if(event?.type==='keydown'&&!['Enter',' '].includes(event.key))return;event?.preventDefault?.();const expanded=cell.classList.toggle('mc8-cell-expanded');cell.setAttribute('aria-expanded',String(expanded));};cell.onclick=toggle;cell.onkeydown=toggle;});
      container.onkeydown=event=>{if(event.key==='Escape'&&fullscreen){fullscreen=false;draw();}};
      const exportButton=container.querySelector('#mc8-live-export');if(exportButton)exportButton.onclick=()=>{
        try{
          if(lateError)throw Error('ยังโหลดหลักฐาน BBL ภายหลังไม่ครบ กรุณาโหลดใหม่ก่อนออก Excel');
          const sheets=buildAuditExportSheets(all,company,date,complete,root.MC8SheetSchema,data?.run?.summary?.bo_first,data?.xbInformation);
          sheets.push(...(root.AccountRecheck?.confirmedSheets(data?.confirmedRechecks||[])||[]));
          if(data?.primaryResult)sheets.push(...root.ManualPrimary.sheets(data.primaryResult));
          if(data?.primaryResult)sheets.push({name:'ประวัติเคสเดิม',title:'สถานะจริงของเคสเดิม · ไม่รวมเป็นยอดผลหลักใหม่',headers:['เคส','บัญชี','ประเภท','สถานะ','ยอด BO เดิม','ยอด STM เดิม'],rows:(data.caseHistory||[]).map(e=>[displayedCaseCode(e,company,date),e.account,e.direction,e.status,e.system_amount,e.bank_amount]),widths:[42,30,18,24,20,20]});
          const filename=`Audit_${company}_${date}_AllCases.xlsx`;
          const result=opts.exportWorkbook?.(sheets,filename,`บริษัท ${company} · วันที่ ${date} · ${waiting.length?'ยังรอ STM · ห้ามยืนยันปิดงาน':'ข้อมูลครบทุกสถานะ'}`);
          if(!result?.ok)throw new Error(result?.reason||'ตัวเขียน Excel ยังไม่พร้อม');
          opts.onExported?.({filename,company,date,rows:all.length,sheets:sheets.length,complete:complete&&!waiting.length});
        }catch(e){error=`ออก Excel ไม่สำเร็จ: ${e.message}`;draw();}
      };
      for(const key of ['pm','direction','status'])container.querySelector(`#mc8-live-${key}`).onchange=e=>{if(key==='pm')pm=e.target.value;else if(key==='direction')direction=e.target.value;else status=e.target.value;page=0;draw();};
      container.querySelectorAll('[data-live-sheet]').forEach(b=>b.onclick=()=>{sheet=b.dataset.liveSheet;page=0;draw();});
      const prev=container.querySelector('#mc8-live-prev'),next=container.querySelector('#mc8-live-next');if(prev)prev.onclick=()=>{page--;draw();};if(next)next.onclick=()=>{page++;draw();};
      const related=shown.flatMap(row=>(row.relatedAlerts||[]).map(alert=>({row,alert})));
      if(related.length)container.insertAdjacentHTML('beforeend',`<section class="mc8-source-note" aria-label="คำเตือนที่ผูกกับรายการเดิม"><b>คำเตือนสงสัยเติมซ้ำ — ไม่เพิ่มจำนวนหรือยอดธุรกรรม</b>${related.map(({row,alert})=>`<p>${esc(row.code)} · ${esc(displayedCaseCode(alert,company,date))} <button data-live-case="${esc(alert.id)}">ตรวจคำเตือน</button></p>`).join('')}</section>`);
      const crossDayWarnings=(sheet==='summary'?all:shown).flatMap(row=>(row.relatedCrossDayWarnings||[]).map(alert=>({row,alert})));
      if(crossDayWarnings.length)container.insertAdjacentHTML('beforeend',`<section class="mc8-source-note" aria-label="คำเตือนข้ามวันที่ผูกกับรายการเดิม"><b>คำเตือนข้ามวัน ${crossDayWarnings.length} รายการผูกกับ BO เดิม — ไม่ใช่ธุรกรรมหรือยอด STM เพิ่ม</b><p>จัดกลุ่มเฉพาะการแสดงเว็บและ Excel · ผลหลักต้นฉบับ เคส และประวัติไม่เปลี่ยน</p>${crossDayWarnings.map(({row,alert})=>`<p>${esc(row.code)} · คำเตือน ${esc(displayedCaseCode(alert,company,date))} · ${esc(alert.detail||'')}${alert.id?` <button data-live-case="${esc(alert.id)}">ดูคำเตือนเดิม</button>`:''}</p>`).join('')}</section>`);
      const newSet=container.querySelector('#mc8-new-primary-cases');if(newSet)newSet.onclick=()=>opts.onNewCaseSet(data.primaryResult.id,()=>load({preserveView:true}));
      container.querySelectorAll('[data-live-case]').forEach(b=>b.onclick=async()=>{
        const row=all.find(r=>r.key===b.dataset.liveCase),liveCase=row?.case||all.flatMap(r=>[...(r.relatedAlerts||[]),...(r.relatedCrossDayWarnings||[])]).find(e=>e.id===b.dataset.liveCase)||(data?.caseHistory||[]).find(e=>e.id===b.dataset.liveCase);
        if(!liveCase?.id){opts.onCaseError?.(new Error('ไม่พบ UUID ของเคสจริง กรุณารีเฟรชข้อมูลแล้วลองใหม่'),null,company);return;}
        const original=b.textContent;b.disabled=true;b.textContent='กำลังเปิด…';
        try{
          if(typeof opts.onCase!=='function')throw new Error('หน้านี้ยังไม่ได้เชื่อมตัวเปิดเคสจริง');
          await opts.onCase(liveCase,company);
        }catch(error){opts.onCaseError?.(error,liveCase,company);}
        finally{if(document.body?.contains?.(b)){b.disabled=false;b.textContent=original;}}
      });
      container.querySelectorAll('[data-live-waiting-case]').forEach(b=>b.onclick=async()=>{
        const row=all.find(r=>r.key===b.dataset.liveWaitingCase);
        if(!canCreateBorrowedWaitingCase(row,complete)||!opts.openBorrowedWaitingCase)return;
        const key=waitingCaseKey(row),scope=viewKey(),g=generation,requestedSheet=sheet,actor=opts.waitingCaseActor?.();
        const request={date,runId:data.run.id||null,primaryId:data.primaryResult?.id||null,
          fileId:row.boSource.fileId,sourceRow:Number(row.boSource.row)};
        if(creatingCases.has(key))return;
        creatingCases.add(key);draw();
        const current=()=>alive()&&opts.signedIn()&&opts.waitingCaseActor?.()===actor&&viewKey()===scope&&generation===g;
        try{
          const result=await opts.openBorrowedWaitingCase(request);
          if(!result?.case_id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.case_id)
            ||![0,1].includes(result.created)||result.company!=='MR9'||result.date!==request.date||result.file_id!==request.fileId
            ||Number(result.source_row)!==request.sourceRow||(result.run_id||null)!==request.runId
            ||(result.primary_id||null)!==request.primaryId)throw Error('ใบรับเคสไม่ตรงขอบเขตที่เลือก');
          if(!current())return;
          caseReceipt=result.created?'เปิดเคสรอ STM แล้ว · ไม่รันกระทบยอดและไม่บันทึกความเสียหาย':'อ้างเคสเดิมแล้ว · ไม่สร้างซ้ำและไม่เปลี่ยนสถานะ';
          const nextGeneration=generation+1;
          await load({preserveView:true});
          if(!alive()||!opts.signedIn()||opts.waitingCaseActor?.()!==actor||viewKey()!==scope||generation!==nextGeneration)return;
          sheet=requestedSheet;draw();
          try{await opts.onCase?.({id:result.case_id,status:result.status},'MR9');}
          catch(e){opts.onCaseError?.(e,{id:result.case_id},'MR9');}
        }catch(e){
          if(current()){
            await load({preserveView:true});
            if(alive()&&opts.signedIn()&&opts.waitingCaseActor?.()===actor&&viewKey()===scope){sheet=requestedSheet;error='ยังยืนยันการเปิดเคสไม่ได้ · '+e.message+' · ตรวจผลล่าสุดก่อนลองอีกครั้ง';draw();}
          }
        }finally{creatingCases.delete(key);if(alive()&&opts.signedIn()&&opts.waitingCaseActor?.()===actor&&viewKey()===scope)draw();}
      });
      container.querySelectorAll('[data-live-file]').forEach(b=>b.onclick=()=>opts.onFile?.(files.find(f=>f.id===b.dataset.liveFile),date,company));
      const createButton=container.querySelector('#mc8-create-bo-cases');
      const exportCasesButton=container.querySelector('#mc8-export-bo-cases');
      if(exportCasesButton)exportCasesButton.onclick=()=>opts.exportBoWaitingCases(data.run.id,caseRowsToCreate);
      if(createButton)createButton.onclick=async()=>{createButton.disabled=true;try{const result=await opts.registerBoSourceCases(data.run.id,caseRowsToCreate);if(!Number.isInteger(result?.created))throw Error('ระบบยังไม่ยืนยันการสร้างเคส');caseReceipt=`${company} ${date} · สร้างเคส ${result.created} · มีเคสเดิม ${result.existing} · จับคู่แล้ว ${result.matched} · ไม่บันทึกความเสียหาย`;await load({preserveView:true});}catch(e){error=`เปิดเคส BO ไม่สำเร็จ: ${e.message}`;draw();}};
    }
    async function load({preserveView=false}={}){
      if(!preserveView)caseReceipt='';
      const g=++generation;if(!preserveView){data=null;files=[];page=0;}holdScopes=[];holdError='';holdLoading=!!opts.loadHoldScopes;error='';fileError='';loading=true;auxLoading=false;draw();
      try{if(!opts.signedIn())throw new Error('กรุณาเข้าสู่ระบบจริงก่อนอ่านข้อมูล Audit');if(opts.loadHoldScopes)Promise.resolve().then(()=>opts.loadHoldScopes()).then(scopes=>{if(!alive()||g!==generation)return;if(!Array.isArray(scopes))throw Error('รูปแบบทะเบียนไม่ถูกต้อง');holdScopes=scopes;holdLoading=false;draw();}).catch(e=>{if(!alive()||g!==generation)return;holdError=e.message;holdLoading=false;draw();});const next=await opts.load(company,date);if(!alive()||g!==generation)return;if(!Array.isArray(next?.cases))throw new Error('รูปแบบผลกระทบยอดไม่ถูกต้อง');
        // A confirmed manual primary can have no automatic run. Its accepted
        // file manifest still identifies the exact BO to read for display.
        const primaryFiles=next.primaryResult?.report?.source_files||[];
        const sourceFileIds=[...new Set(primaryFiles.map(item=>item?.file?.id||item?.id).filter(Boolean))];
        data=next;files=[...(next.lateBbl?.files||[])];loading=false;auxLoading=!!(opts.loadFiles&&(next.run?.id||sourceFileIds.length));draw();
        if(auxLoading){try{files=[...new Map([...(await opts.loadFiles(next.run?.id||null,sourceFileIds)),...(next.lateBbl?.files||[])].map(file=>[file.id,file])).values()];if(!alive()||g!==generation)return;const operatorErrors=await hydrateBoOperators(next,files,opts.readBoRecords);if(operatorErrors?.length)fileError='อ่านชื่อผู้ดำเนินการไม่ครบ: '+operatorErrors.join(' · ');const bayErrors=await hydrateBayStatementDisplay(next,files,opts.readBayRecords);if(bayErrors?.length)fileError=[fileError,'อ่านรายละเอียด STM BAY ไม่ครบ: '+bayErrors.join(' · ')].filter(Boolean).join(' · ');}catch(e){fileError=`โหลดทะเบียนไฟล์ไม่ได้: ${e.message}`;}}}catch(e){error=e.message;}finally{if(alive()&&g===generation){loading=false;auxLoading=false;draw();}}
    }
    container.auditRefreshInPlace=async()=>{
      if(!alive())return false;
      const table=container.querySelector('.mc8-scroll'),top=table?.scrollTop||0,left=table?.scrollLeft||0;
      const x=window.scrollX,y=window.scrollY;
      await load({preserveView:true});
      if(!alive())return false;
      const next=container.querySelector('.mc8-scroll');if(next){next.scrollTop=top;next.scrollLeft=left;}
      window.scrollTo(x,y);
      if(error)throw Error(error);
      return true;
    };
    load();
  }
  root.MC8LiveSheets={mount,ambCaseExplanation,catpayCaseExplanation,resultComplete,bayStatementDisplayRecords,hydrateBoOperators,hydrateBayStatementDisplay,bayStatementDisplay,informationSheets,rowsOf,accountReviewGroups,holdForAccount,filter,filterAndSortEntries,columnMatch,providerOf,sheetOf,summarize,summaries,auditStatus,canOpenRealCase,canCreateBorrowedWaitingCase,buildAuditExportSheets,tableView,providerHeader,providerFooter,pmAmountHeader,COMPANIES,SHEETS,ALL_HEADERS,STATEMENT_HEADERS};
  if(typeof module!=='undefined')module.exports=root.MC8LiveSheets;
})(typeof window==='undefined'?globalThis:window);
