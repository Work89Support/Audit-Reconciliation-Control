(function(root){
 'use strict';
 // Generated report SVG only. Rendering stays in the current browser.
 async function fromSvg(svg,options={}){
  await root.document.fonts?.ready;
  const url=root.URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'})),image=new root.Image();
  try{
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{image.src='';reject(Error('สร้างภาพนานเกินกำหนด กรุณาลดช่วงวันที่'));},15000);image.onload=()=>{clearTimeout(timer);resolve();};image.onerror=()=>{clearTimeout(timer);reject(Error('สร้างภาพ PNG ไม่สำเร็จ'));};image.src=url;});
   const w=image.naturalWidth,h=image.naturalHeight;
   if(!w||!h||w*h>32000000||Math.max(w,h)>30000)throw Error('รายงานยาวเกินขนาดภาพ กรุณาลดช่วงวันที่หรือใช้ Excel');
   const requested=options.scale??2;if(!Number.isFinite(requested)||requested<=0||requested>2)throw Error('ขนาดภาพไม่ถูกต้อง');
   const scale=Math.min(requested,Math.sqrt(32000000/(w*h)),30000/Math.max(w,h)),canvas=root.document.createElement('canvas');
   canvas.width=Math.floor(w*scale);canvas.height=Math.floor(h*scale);
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('เบราว์เซอร์สร้างภาพไม่ได้');
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=0;
   if(!blob)throw Error('สร้างภาพไม่สำเร็จ กรุณาลดช่วงวันที่');return blob;
  }finally{image.onload=image.onerror=null;root.URL.revokeObjectURL(url);}
 }
 root.ReportPng={fromSvg};if(typeof module!=='undefined')module.exports=root.ReportPng;
})(typeof window==='undefined'?globalThis:window);
