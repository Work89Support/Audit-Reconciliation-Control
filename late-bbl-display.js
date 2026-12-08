/* Supplementary persisted evidence only. This module never matches or writes cases. */
(function(root){
 'use strict';
 const direction=v=>v==='ฝาก'||v==='deposit'?'deposit':v==='ถอน'||v==='withdraw'?'withdraw':'';
 const digits=v=>String(v??'').replace(/\D/g,'');
 const cents=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Math.round(Number(v)*100):null;
 const sourceKey=(id,row)=>`${id}|${row}`;
 const scopeKey=(company,account,dir)=>[company,digits(account),direction(dir)].join('|');
 function evidence(data,company){
  const payload=data?.lateBbl;
  if(!payload)return {files:[],records:[],items:[],error:data?.lateBblError||''};
  if(!Array.isArray(payload.files)||!Array.isArray(payload.items)||!Array.isArray(payload.issues||[])||!Array.isArray(payload.reviews||[])
   ||payload.read_only!==true||payload.company!==company||payload.business_date!==data.run?.business_date
   ||(payload.run_id||null)!==(data.run?.id||null)
   ||(payload.primary_id||null)!==(data.primaryResult?.id||null))
   return {files:[],records:[],items:[],error:'ขอบเขตหลักฐาน BBL ไม่ตรงกับผลหลัก กรุณาโหลดใหม่'};
  const records=[],seen=new Set(),files=[];
  for(const file of payload.files||[]){
   if(file.company!==company||file.business_date!==payload.business_date||!file.id
    ||!['completed','review'].includes(file.outcome)||!Array.isArray(file.rows)
    ||Number(file.row_count)!==file.rows.length)
    return {files:[],records:[],items:[],error:'หลักฐาน BBL อ่านไม่ครบ กรุณาตรวจไฟล์ต้นฉบับ'};
   for(const row of file.rows){
    const key=sourceKey(file.id,row.rowNo),amount=cents(row.amount);
    if(seen.has(key)||!Number.isInteger(Number(row.rowNo))||Number(row.rowNo)<1
     ||row.bank!=='BBL'||row.date!==payload.business_date||(row.company&&row.company!==company)
     ||!/^\d{6,}$/.test(String(row.account||''))||!direction(row.direction)
     ||amount===null||amount<0||!String(row.raw||'').trim())
     return {files:[],records:[],items:[],error:'แถวหลักฐาน BBL ไม่ครบหรือขัดกัน กรุณาตรวจต้นฉบับ'};
    seen.add(key);records.push({key,file,row});
   }
   files.push(file);
  }
  return {files,records,items:payload.items||[],reviews:payload.reviews||[],error:[data?.lateBblError,...(payload.issues||[]).map(i=>`${i.file_name}: ${i.reason}`)].filter(Boolean).join(' · ')};
 }
 function project(data,rows,company){
  const info=evidence(data,company);
  if(!info.records.length)return rows;
  const output=rows.map(row=>({...row})),consumedReviews=new Set(),used=new Set(output.filter(r=>r.pmSource?.fileId).map(r=>sourceKey(r.pmSource.fileId,r.pmSource.row)));
  const counts=new Map();for(const item of info.items)counts.set(item.exception_id,(counts.get(item.exception_id)||0)+1);
  const available=new Set(info.records.map(r=>scopeKey(company,r.row.account,r.row.direction)));
  for(const record of info.records){
   const {file,row,key}=record;if(used.has(key))continue;
   const links=info.items.filter(i=>i.source_file_id===file.id&&Number(i.source_row)===Number(row.rowNo)
    &&cents(i.amount)===cents(row.amount)&&digits(i.account)===row.account&&direction(i.direction)===direction(row.direction)
    &&i.evidence?.raw===row.raw&&i.evidence?.date===row.date&&cents(i.evidence?.amount)===cents(row.amount));
   let candidates=links.length===1&&counts.get(links[0].exception_id)===1?output.filter(r=>r.case?.id===links[0].exception_id
    &&r.case.status==='closed'&&r.case.closure_rule==='late-bbl-exact-open-case-v1'
    &&r.case.late_bbl_source_file_id===file.id&&r.company===company
    &&digits(r.case.account||r.account)===row.account&&direction(r.direction)===direction(row.direction)
    &&cents(r.boAmount)===cents(row.amount)&&!r.pmSource?.fileId):[];
   // This is a read projection of an already approved pair, never a match
   // by amount/order. Both closed members must carry the same stored pair ID
   // and approver; the STM member must still point to this exact ledger row.
   const manualReviews=(info.reviews||[]).filter(v=>{
    const e=v.exception,src=e?.customer_details?.source_rows?.stm;
    return v.source_file_id===file.id&&Number(v.source_row)===Number(row.rowNo)
     &&e?.company===company&&e.business_date===row.date&&e.run_id===data.run.id
     &&e.status==='closed'&&e.manual_pair_id&&e.approved_by&&e.approved_at
     &&e.superseded_by_exception_id==null&&e.ex_type==='missing_bo'
     &&e.account===row.account&&direction(e.direction)===direction(row.direction)
     &&cents(e.bank_amount)===cents(row.amount)&&cents(e.system_amount)===null
     &&e.stm_raw===row.raw&&src?.fileId===file.id&&Number(src.row)===Number(row.rowNo)
     &&e.customer_details?.source_rows?.bo==null;
   });
   let manualReview=null;
   if(!candidates.length&&manualReviews.length===1){
    const e=manualReviews[0].exception;
    const peers=(info.reviews||[]).filter(v=>v.exception?.manual_pair_id===e.manual_pair_id);
    const matched=output.filter(r=>r.case?.id!==e.id&&r.case?.manual_pair_id===e.manual_pair_id
     &&r.case.status==='closed'&&r.case.approved_by===e.approved_by&&r.case.approved_at
     &&r.case.superseded_by_exception_id==null&&r.case.run_id===e.run_id
     &&r.case.ex_type==='missing_stm'&&r.company===company&&r.case.business_date===row.date
     &&digits(r.case.account||r.account)===row.account&&direction(r.direction)===direction(row.direction)
     &&cents(r.boAmount)===cents(row.amount)&&!r.pmSource?.fileId
     &&r.case.customer_details?.source_rows?.bo?.fileId
     &&Number(r.case.customer_details?.source_rows?.bo?.row)>0);
    if(peers.length===1&&matched.length===1){candidates=matched;manualReview=e;}
   }
   const pmSource={fileId:file.id,fileName:file.file_name,row:Number(row.rowNo),date:row.date,
    amountColumn:'จำนวนเงิน STM',noTime:!!row.noTime,sec:row.noTime?null:row.sec,raw:row.raw,
    ...(row.page!=null?{page:row.page}:{}),sourceLine:row.sourceLine??Number(row.rowNo),balance:row.balance};
   const displayed={lateBbl:true,pmAmount:Number(row.amount),pmDate:row.date,
    pmTime:row.noTime?`${row.date} (ไม่มีเวลา)`:row.date+' '+new Date(Number(row.sec||0)*1000).toISOString().slice(11,19),
    pm:{bank:'BBL',account:row.custAccount||'',tail:row.tail||'',name:row.custName||row.name||'',reference:row.ref||''},
    pmSource,pmRaw:row.raw};
   if(candidates.length===1){
    Object.assign(candidates[0],displayed,{isPair:true,waiting:false,lateBblResolved:true,
     ...(manualReview?{lateBblManualPair:true,manualPairId:manualReview.manual_pair_id}:{}),
     reason:[candidates[0].reason,manualReview?'หลักฐาน BBL เข้าภายหลัง · Audit ยืนยันจับคู่เองแล้ว':'หลักฐาน BBL เข้าภายหลัง · ผูกกับเคสเดิมที่ปิดแล้ว'].filter(Boolean).join(' · ')});
    if(manualReview)consumedReviews.add(manualReview.id);
   }else{
    const reviews=(info.reviews||[]).filter(i=>i.source_file_id===file.id&&Number(i.source_row)===Number(row.rowNo)
     &&i.exception?.company===company&&i.exception.business_date===row.date&&i.exception.account===row.account
     &&direction(i.exception.direction)===direction(row.direction)&&i.exception.ex_type==='missing_bo'
     &&i.exception.superseded_by_exception_id==null&&cents(i.exception.bank_amount)===cents(row.amount)
     &&cents(i.exception.system_amount)===null&&i.exception.stm_raw===row.raw
     &&i.exception.customer_details?.source_rows?.stm?.fileId===file.id
     &&Number(i.exception.customer_details?.source_rows?.stm?.row)===Number(row.rowNo)
     &&i.exception.customer_details?.source_rows?.bo==null);
    if(reviews.length===1){
     const e=reviews[0].exception,existing=output.filter(r=>r.case?.id===e.id);
     if(existing.length<=1){
      const review={...displayed,key:e.id,company,account:row.account,direction:direction(row.direction),
       isPair:false,waiting:false,kind:e.status==='closed'?'closed':'review',lateBblUnpaired:true,
       boAmount:null,bo:{},boDate:'',boTime:'',case:e,code:e.code,exType:'missing_bo',
       reason:e.resolution_note||'BBL ไม่มีคู่ BO ที่ยืนยัน · เคสตรวจจากแถวต้นฉบับ ไม่ใช่การจับคู่หรือปิดเคส'};
      if(existing.length)Object.assign(existing[0],review);else output.push(review);
      used.add(key);continue;
     }
    }
    output.push({...displayed,key:`late-bbl-${key}`,company,account:row.account,direction:direction(row.direction),
     isPair:false,waiting:false,kind:'review',lateBblUnpaired:true,boAmount:null,bo:{},boDate:'',boTime:'',
     code:`BBL แถว ${row.rowNo}`,exType:'late_bbl_unpaired',
     reason:'ได้รับ BBL ภายหลัง · แสดงแถวต้นฉบับแยกไว้ ยังไม่มีคู่ BO ที่ยืนยัน'});
   }
   used.add(key);
  }
  for(const row of output){
   if(!row.lateBbl&&cents(row.pmAmount)===null&&available.has(scopeKey(row.company,row.account,row.direction))){
    row.waiting=false;row.lateBblPending=true;
    row.reason=[row.reason,'ได้รับ BBL แล้ว · ยังไม่มีหลักฐานยืนยันคู่ของ BO แถวนี้'].filter(Boolean).join(' · ');
   }
  }
  return output.filter(r=>!consumedReviews.has(r.case?.id));
 }
 const api={evidence,project,scopeKey};root.LateBblDisplay=api;
 if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
