'use strict';
const MESSAGE_ID=/^[0-9a-f]{8,64}$/i;
function candidateMessageIds(items){
 const ids=[...new Set(items.map(i=>String(i?.json?.id||'')).filter(Boolean))];
 if(ids.some(id=>!MESSAGE_ID.test(id))||ids.length>20)throw Error('Invalid bounded Gmail message scope');
 return ids;
}
function mailPullReceiptUrl(base,items){
 const ids=candidateMessageIds(items);
 if(!ids.length)throw Error('No candidate messages for receipt lookup');
 return String(base).replace(/\/$/,'')+'/rest/v1/mail_batches?select=id,gmail_message_id,source_email,status,file_count,source_files(id,file_name,size_bytes,storage_path)&gmail_message_id=in.('+ids.join(',')+')';
}
function mailPullReceipt(request,items,storedItems,upstreamErrors=[]){
 if(!request?.id||!request?.source_email)throw Error('Missing claimed mail pull request');
 const ids=candidateMessageIds(items),wanted=new Set(ids),rows=storedItems.flatMap(i=>Array.isArray(i?.json)?i.json:[i?.json]).filter(Boolean);
 const failures=[],verified=[],files=new Set();let fileCount=0;
 const errors=upstreamErrors.filter(Boolean).map(e=>String(typeof e==='object'?(e.message||e.description||JSON.stringify(e)):e).slice(0,300));
 for(const r of rows){if(r.error)errors.push(String(r.error.message||r.error).slice(0,300));else if(r.gmail_message_id&&!wanted.has(String(r.gmail_message_id)))failures.push({code:'unexpected_message'});}
 for(const id of ids){
  const matches=rows.filter(r=>String(r.gmail_message_id||'')===id);
  if(matches.length!==1){failures.push({message_id:id,code:matches.length?'duplicate_batch':'missing_batch'});continue;}
  const b=matches[0],source=String(b.source_email||'').trim().toLowerCase();
  if(source!==String(request.source_email).trim().toLowerCase()){failures.push({message_id:id,code:'source_mismatch'});continue;}
  const list=Array.isArray(b.source_files)?b.source_files:[],declared=Number(b.file_count),local=new Set();
  if(!['stored','parsed','completed'].includes(b.status)||!Number.isInteger(declared)||declared<1||list.length!==declared){failures.push({message_id:id,code:'incomplete_files'});continue;}
  if(list.some(f=>!f?.id||!f.file_name||!String(f.storage_path||'').trim()||!Number.isFinite(Number(f.size_bytes))||Number(f.size_bytes)<=0||local.has(f.id)||files.has(f.id)||(local.add(f.id),false))){failures.push({message_id:id,code:'invalid_or_duplicate_file'});continue;}
  for(const file of list)files.add(file.id);fileCount+=list.length;verified.push(id);
 }
 const error=failures.length>0||errors.length>0;
 return {id:request.id,status:error?'error':ids.length>=20?'partial':'completed',found:ids.length,imported:verified.length,skipped:0,
  error:error?'ยืนยันใบรับจากคลังไม่ครบ: '+[...failures.map(f=>f.code+(f.message_id?' '+f.message_id:'')),...errors].join(' | ').slice(0,1800):null,
  receipt:{archive_only:true,limit:20,version:'mail-pull-stored-receipt-v1',message_ids:ids,verified_message_ids:verified,stored_file_count:fileCount,failures,upstream_errors:errors,intake_replayed:false}};
}
module.exports={candidateMessageIds,mailPullReceiptUrl,mailPullReceipt};
