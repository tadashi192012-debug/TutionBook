function p(t){const e=t==null?"":String(t);return/[",\n\r]/.test(e)?`"${e.replace(/"/g,'""')}"`:e}function f(t,e=!0){const n=t.map(s=>s.map(p).join(",")).join(`\r
`);return`${e?"\uFEFF":""}${n}`}function d(t){const e=t.replace(/^\uFEFF/,""),n=[];let s=[],o="",r=!1;for(let i=0;i<e.length;i+=1){const l=e[i];if(r){l==='"'?e[i+1]==='"'?(o+='"',i+=1):r=!1:o+=l;continue}l==='"'?r=!0:l===","?(s.push(o),o=""):l===`
`?(s.push(o),o="",s.some(a=>a.trim()!=="")&&n.push(s),s=[]):l==="\r"||(o+=l)}return s.push(o),s.some(i=>i.trim()!=="")&&n.push(s),n}function h(t,e,n){const s=new Blob([e],{type:n}),o=URL.createObjectURL(s),r=document.createElement("a");r.href=o,r.download=t,document.body.appendChild(r),r.click(),r.remove(),setTimeout(()=>URL.revokeObjectURL(o),1e3)}function c(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function g(t){return`<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="header"><Font ss:Bold="1"/><Interior ss:Color="#EDF2EF" ss:Pattern="Solid"/></Style>
  </Styles>
  ${t.map(n=>{const s=n.rows.map((o,r)=>{const i=o.map(a=>`<Cell><Data ss:Type="${typeof a=="number"&&Number.isFinite(a)?"Number":"String"}">${c(a)}</Data></Cell>`).join("");return`<Row${r===0?' ss:StyleID="header"':""}>${i}</Row>`}).join("");return`<Worksheet ss:Name="${c(n.name.slice(0,31))}"><Table>${s}</Table></Worksheet>`}).join("")}
</Workbook>`}function b(t){return t.map(e=>e.map(n=>String(n??"").replace(/\t/g," ").replace(/\r?\n/g," ")).join("	")).join(`
`)}function y(t){return t.replace(/\r\n/g,`
`).replace(/\r/g,`
`).split(`
`).filter((e,n,s)=>!(n===s.length-1&&e==="")).map(e=>e.split("	"))}export{g as a,y as b,b as c,h as d,d as p,f as t};
