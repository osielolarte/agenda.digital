'use strict';
function csvCell(value){
 if(value===null||value===undefined)return '';
 let text=String(value);
 if(/^[=+\-@\t\r]/.test(text))text="'"+text;
 return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
}
function buildCsv(headers,rows){
 const lines=[headers,...rows].map(row=>row.map(csvCell).join(','));
 return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
function csvFilename(parts){
 const slug=parts.map(p=>String(p??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'')).filter(Boolean).join('-');
 return (slug||'agenda-digital')+'.csv';
}
function downloadCsv(filename,headers,rows){
 const blob=new Blob([buildCsv(headers,rows)],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;
 try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
 if(typeof toast==='function')toast('Archivo CSV descargado');
}
