'use strict';
function collectPrintCssRules(styleSheets=document.styleSheets){
 const mediaRule=typeof CSSRule!=='undefined'?CSSRule.MEDIA_RULE:4;
 let rules='';
 for(const sheet of styleSheets||[]){
  try{
   for(const rule of sheet.cssRules||[]){
    rules+=rule.cssText+'\n';
    if(rule.type===mediaRule&&String(rule.conditionText||'').includes('print')){
     rules+=Array.from(rule.cssRules||[]).map(r=>r.cssText).join('\n')+'\n';
    }
   }
  }catch{}
 }
 return rules;
}
async function withPrintFrame({widthMm,heightMm,extraCss=''},callback){
 const frame=document.createElement('iframe');
 frame.setAttribute('aria-hidden','true');
 frame.style.cssText=`position:fixed;left:-10000px;top:0;width:${widthMm}mm;height:${heightMm}mm;visibility:hidden;border:0`;
 document.body.appendChild(frame);
 try{
  const doc=frame.contentDocument;
  doc.open();
  doc.write('<!doctype html><html><head></head><body class="attendance-printing"></body></html>');
  doc.close();
  doc.documentElement.dataset.theme=document.documentElement?.dataset?.theme||'blue';
  const style=doc.createElement('style');
  const rules=collectPrintCssRules(document.styleSheets);
  style.textContent=extraCss?rules+'\n'+extraCss:rules;
  doc.head.appendChild(style);
  await doc.fonts?.ready;
  return await callback(doc,frame);
 }finally{
  frame.remove();
 }
}
async function fitStudentReportPage(print,page){
 if(!print||!page)return;
 return withPrintFrame({
  widthMm:196,
  heightMm:259,
  extraCss:'#attendance-print{display:block!important;width:196mm!important}.activity-page-content{width:196mm!important;transform:none!important}',
 },async doc=>{
  const root=print.cloneNode(false);
  root.appendChild(page.cloneNode(true));
  doc.body.appendChild(root);
  await doc.fonts?.ready;
  const copy=root.firstElementChild;
  const measured=Math.max(copy.scrollHeight,copy.getBoundingClientRect().height,1);
  const scale=Math.min(1,(259*96/25.4-16)/measured*.94);
  page.style.setProperty('--student-report-scale',String(scale));
 });
}
async function fitAttendanceToPage(print){
 const width=259,height=195,pxPerMm=96/25.4;
 return withPrintFrame({widthMm:width,heightMm:height},async doc=>{
  const copy=print.cloneNode(true);
  doc.body.appendChild(copy);
  await doc.fonts?.ready;
  const table=copy.querySelector('.attendance-matrix, .evaluation-table'),maxHeight=height*pxPerMm;
  if(!table){
   const scale=Math.min(1,(maxHeight-12)/Math.max(copy.getBoundingClientRect().height,copy.scrollHeight,1)*0.88);
   print.style.setProperty('--print-scale',String(scale));
   return;
  }
  copy.style.height='auto';
  copy.style.setProperty('--attendance-table-height','auto');
  const naturalHeight=copy.getBoundingClientRect().height,tableHeight=table.getBoundingClientRect().height;
  const available=Math.max(tableHeight,maxHeight-(naturalHeight-tableHeight)-2);
  copy.style.setProperty('--attendance-table-height',available+'px');
  const contentHeight=copy.getBoundingClientRect().height;
  const scale=Math.min(1,(maxHeight-2)/Math.max(contentHeight,copy.scrollHeight,1));
  print.style.setProperty('--attendance-table-height',available+'px');
  print.style.setProperty('--attendance-page-scale',String(scale));
  print.style.setProperty('--attendance-page-width',width/scale+'mm');
 });
}
async function fitGeneralReportPages(print,targets){
 const width=195.9,height=259.4,pxPerMm=96/25.4;
 return withPrintFrame({widthMm:width,heightMm:height},async doc=>{
  const copy=print.cloneNode(true);
  doc.body.appendChild(copy);
  await doc.fonts?.ready;
  const availableHeight=height*pxPerMm-8;
  const copyTargets=targets.length?Array.from(copy.querySelectorAll('.general-report-page')):[copy];
  const realTargets=targets.length?targets:[print];
  for(let idx=0;idx<copyTargets.length;idx++){
   const copyPage=copyTargets[idx],realPage=realTargets[idx];
   copyPage.style.setProperty('--general-report-scale','1');
   const report=copyPage.querySelector('.general-student-report');
   if(!report)continue;
   if(print.classList.contains('incident-report-print')){
    let fontLow=10,fontHigh=15;
    for(let i=0;i<18;i++){
     const font=(fontLow+fontHigh)/2;
     copyPage.style.setProperty('--incident-font-size',font+'px');
     if(report.scrollHeight<=availableHeight)fontLow=font;else fontHigh=font;
    }
    copyPage.style.setProperty('--incident-font-size',fontLow+'px');
    realPage.style.setProperty('--incident-font-size',fontLow+'px');
   }
   let low=.01,high=1;
   // Reflow at each candidate width: the final result fills the printable width.
   for(let i=0;i<24;i++){
    const candidate=(low+high)/2;
    copyPage.style.setProperty('--general-report-scale',String(candidate));
    const measured=Math.max(report.scrollHeight*candidate,report.getBoundingClientRect().height);
    if(measured<=availableHeight)low=candidate;else high=candidate;
   }
   realPage.style.setProperty('--general-report-scale',String(low));
  }
 });
}
async function fitGeneralReportToPage(print){return fitGeneralReportPages(print,[])}
async function fitGeneralReportsToPages(print){return fitGeneralReportPages(print,Array.from(print.querySelectorAll('.general-report-page')))}
async function printLetterPage({className='',html='',orientation='portrait'}={}){
 if(typeof saveQueue!=='undefined')await saveQueue;
 const previous=typeof $==='function'?$('#attendance-print'):document.querySelector?.('#attendance-print');
 previous?.remove();
 const print=document.createElement('section');
 print.id='attendance-print';
 print.className=['activity-report-print','student-report-print',className].filter(Boolean).join(' ');
 print.innerHTML=`<style media="print">@page{size:letter ${orientation};margin:10mm}</style>${html}`;
 document.body.appendChild(print);
 await fitStudentReportPage(print,print.querySelector('.activity-page-content'));
 print.dataset.printReady='true';
 document.body.classList.add('attendance-printing');
 window.print();
 return print;
}
