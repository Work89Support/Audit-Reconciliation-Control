import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export function patchSourceCopySelection(workflow){
 const out=structuredClone(workflow);
 const node=out.nodes.find(n=>n.name==='เลือกไฟล์ของบริษัท');
 assert(node?.parameters?.jsCode,'Missing effective source selector');
 if(node.parameters.jsCode.includes('source-copy-byte-proof-v1'))return out;
 // Manual selection must retain every explicit receipt, including same-name
 // files. Only the automatic newest-copy selector has this fallback block.
 if(!node.parameters.jsCode.includes('const healthyNames=new Set'))return out;
 const before="const healthyNames=new Set(candidates.filter(f=>f.parsed===true).map(f=>keyOf(f.file_name)));\nconst readable=candidates.filter(f=>f.parsed===true||/(?:^|[^A-Z])BBL(?:[^A-Z]|$)|ธนาคารกรุงเทพ/i.test(String(f.file_name||''))||!healthyNames.has(keyOf(f.file_name)));";
 const after=`// source-copy-byte-proof-v1: a parsed filename alone cannot vouch for different bytes.
const copyKey=f=>{
  const fingerprint=String(f.storage_object_etag||f.checksum||'').trim();
  const size=f.storage_size_bytes??f.size_bytes;
  return keyOf(f.file_name)+'|'+String(f.kind)+'|'+String(f.batch_business_date)
    +'|'+(fingerprint&&size!=null?fingerprint+'|'+String(size):'physical:'+String(f.id));
};
const healthyNames=new Set(candidates.filter(f=>f.parsed===true).map(copyKey));
const readable=candidates.filter(f=>f.parsed===true||/(?:^|[^A-Z])BBL(?:[^A-Z]|$)|ธนาคารกรุงเทพ/i.test(String(f.file_name||''))||!healthyNames.has(copyKey(f)));`;
 assert.equal(node.parameters.jsCode.split(before).length,2,'Unreviewed effective source selector');
 node.parameters.jsCode=node.parameters.jsCode.replace(before,after);
 return out;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [input,output]=process.argv.slice(2);assert(input&&output,'input.json output.json required');
 await fs.writeFile(output,JSON.stringify(patchSourceCopySelection(JSON.parse(await fs.readFile(input,'utf8'))),null,2)+'\n');
}
