// Compare the same immutable file across native extraction and OCR. A successful
// OCR request is not evidence that it retained every transaction in the PDF.
export const kbankPdfCoverageGuard = `
// KBANK native/OCR coverage v1: never accept fewer rows than the native PDF proves.
if(!parseError&&ext==='pdf'&&['KBANK','LBK'].includes(norm.header?.bank||norm.format?.bank||'')){
  let nativePdfEvidence=null;
  try{nativePdfEvidence=$('ตรวจรายการ PDF ก่อน OCR').item.json;}catch{}
  if(nativePdfEvidence){
    if(String(nativePdfEvidence.native_source_file_id||'')!==String(file.id||'')||!file.id){
      parseError='KBANK ตรวจความครบไม่ได้: หลักฐาน PDF ก่อน OCR ไม่ตรงกับไฟล์นี้';
    }else{
      const nativeQuality=nativePdfEvidence.native_quality||{};
      const nativeMinimum=Number(nativeQuality.parsedRows||0)+(Array.isArray(nativeQuality.unreadRows)?nativeQuality.unreadRows.length:0);
      const currentRows=Number(norm.quality?.parsedRows||0);
      if(currentRows<nativeMinimum)parseError='KBANK อ่านรายการไม่ครบ: ได้ '+currentRows+' จากอย่างน้อย '+nativeMinimum+' รายการที่พบใน PDF ต้นฉบับ — ไม่ใช้ผลที่ขาดกระทบยอด';
    }
  }
}
`;
