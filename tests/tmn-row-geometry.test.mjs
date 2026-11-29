import assert from'node:assert/strict';import{createRequire}from'node:module';const require=createRequire(import.meta.url),G=require('../tmn-row-geometry.js'),OCR=require('../tmn-page-ocr.js');
const file={id:'fake-physical-source',kind:'stm_pdf',file_name:'UFABET7M_STM_TMN_รุ่งฟ้า_DW_2026-11-22.pdf'},job={company:'UFABET7M',business_date:'2026-11-22'};
const region={row:1,desc:[10,10,20,20],amount:[50,10,20,20],time:[10,40,20,20],bottomClipped:false};
const page=(i,text,rows=[region])=>({page:i,pageCount:2,sourceFileId:file.id,sourceSha256:'a'.repeat(64),pageSha256:'b'.repeat(64),sourceImageSha256:'c'.repeat(64),rowLayout:true,geometry:{version:'tmn-pixel-row-v1',width:591,height:1280,header:[0,110,591,30],rows},text});
const e={version:'tmn-page-ocr-v1',sourceFileId:file.id,sourceSha256:'a'.repeat(64),pageCount:2,pages:[page(1,'HEAD\n22 พฤศจิกายน 2569\nROW 0001\nรับเงินจาก ทดสอบ\n+฿ 4,000.00\n08:44'),page(2,'HEAD\nROW 0001\nรับเงินจาก ทดสอบ\n+฿ 4,000.00\n08:44\nTAIL')]};
let bound=G.bind(e),out=OCR.normalize(bound,file,job);assert.equal(out.records.length,2);assert.deepEqual(out.records.map(r=>r.sourceRowId),['P1-R1','P2-R1']);assert.deepEqual(out.records[0].sourceRegions.desc,region.desc);assert.equal(out.records[0].sourceImageSha256,'c'.repeat(64));assert.equal(e.pages[0].rowEvidence,undefined,'input must remain unchanged');
const bad=structuredClone(e);bad.pages[1].text=bad.pages[1].text.replace('ROW 0001','ROW 0002');assert.throws(()=>OCR.normalize(G.bind(bad),file,job),/coverage/);
const missing=structuredClone(e);missing.pages[0].text=missing.pages[0].text.replace('+฿ 4,000.00','');assert.throws(()=>OCR.normalize(G.bind(missing),file,job),/missing\/ambiguous amount/);
const two=structuredClone(e);two.pages[0].text+='\n+฿ 4,000.00';assert.throws(()=>OCR.normalize(G.bind(two),file,job),/missing\/ambiguous amount/);
const cut=structuredClone(e);cut.pages[0].geometry.rows[0].bottomClipped=true;cut.pages[0].text=cut.pages[0].text.replace('08:44','');cut.pages[1].text='HEAD\n08:44\n'+cut.pages[1].text;out=OCR.normalize(G.bind(cut),file,job);assert.equal(out.records.length,2);assert.equal(out.records[0].sourceFragments[0].page,2);assert.equal(out.records[1].sourceFragments.length,0);
const noProof=structuredClone(cut);noProof.pages[0].geometry.rows[0].bottomClipped=false;assert.throws(()=>OCR.normalize(G.bind(noProof),file,job),/cropped source row|missing\/ambiguous time/);
const multiple=structuredClone(cut);multiple.pages[1].text=multiple.pages[1].text.replace('HEAD','HEAD\n07:43');assert.throws(()=>OCR.normalize(G.bind(multiple),file,job),/cropped source row|missing\/ambiguous time/);
// Physical band discovery, absence checks and deterministic pixel copying.
const width=400,height=900,pixels=new Uint8Array(width*height*3);pixels.fill(255);
function black(x,y,w,h){for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)pixels.fill(0,(yy*width+xx)*3,(yy*width+xx)*3+3);}
for(const y of [140,300]){black(90,y,120,10);black(320,y,30,10);}
const geometry=G.analyze({width,height,data:pixels});assert.equal(geometry.rows.length,2);for(const r of geometry.rows)assert.ok(r.desc.every(Number.isInteger)&&r.time.every(Number.isInteger));
const flow=G.reflow({width,height,data:pixels},geometry),again=G.reflow({width,height,data:pixels},geometry);assert.deepEqual(flow.data,again.data);assert.equal(flow.blocks.length,4);assert.ok(flow.blocks[2].y>flow.blocks[1].y);assert.ok(flow.data.some(x=>x===0),'every later block must actually be painted');
assert.throws(()=>G.analyze({width,height,data:new Uint8Array(width*height*3).fill(255)}),/bands unavailable/);
// ภาพไม่มีแถบนำทาง: เวลาที่อยู่ท้ายภาพต้องไม่ถูกตัวครอปกันทิ้ง 10%
const lower={width:400,height:800,data:new Uint8Array(400*800*3).fill(255)};
const ink=(x,y,w,h,value)=>{for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)lower.data.fill(value,(yy*400+xx)*3,(yy*400+xx)*3+3);};
ink(90,750,120,10,0);ink(320,750,30,10,0);ink(90,780,40,8,145);
const lowerGeometry=G.analyze(lower),clock=lowerGeometry.rows[0].time;
assert.ok(clock[1]<=780&&clock[1]+clock[3]>=788,'ต้องเก็บเวลาในภาพจริงครบแม้อยู่ท้ายสุด');
// A short final screenshot uses the same columns as a full phone capture.
// Keep both rows and their real crops instead of rejecting its aspect ratio.
function compactImage(height=651){
 const image={width:1080,height,data:new Uint8Array(1080*height*3).fill(255)};
 const fill=(x,y,w,h,value)=>{for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)image.data.fill(value,(yy*1080+xx)*3,(yy*1080+xx)*3+3);};
 for(const y of (height===651?[254,468]:[254])){fill(210,y,400,30,0);fill(840,y,180,30,0);fill(230,y+70,170,24,145);}
 return image;
}
for(const height of [651,410]){
 const image=compactImage(height),g=G.analyze(image),flow=G.reflow(image,g);
 assert.equal(g.rows.length,height===651?2:1);
 for(const r of g.rows){
  for(const crop of [r.desc,r.amount,r.time])assert.ok(crop[0]>=0&&crop[1]>=0&&crop[0]+crop[2]<=image.width&&crop[1]+crop[3]<=image.height);
  assert.ok(r.time[1]+r.time[3]>=r.desc[1]+70+24,'visible time stays inside its own row crop');
 }
 assert.equal(flow.blocks.length,g.rows.length+2);
 assert.deepEqual(flow.data,G.reflow(image,g).data,'short-page crop must be lossless and deterministic');
}
const noAmount=compactImage();
for(let y=248;y<300;y++)noAmount.data.fill(255,(y*1080+799)*3,(y*1080+1069)*3);
assert.throws(()=>G.analyze(noAmount),/physical amount missing/,'short pages still need a visible amount for every row');
assert.throws(()=>G.analyze({width:1080,height:200,data:new Uint8Array(1080*200*3)}),/Unsupported/,'header-only fragments do not prove a transaction');
assert.throws(()=>G.analyze({width:1080,height:651,data:new Uint8Array(10)}),/Unsupported/);
console.log('PASS physical TMN row crops, duplicate occurrences, source-region evidence, no mutation and strictly proven cropped continuation; no services or database writes');
