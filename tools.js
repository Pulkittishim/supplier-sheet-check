/* File selection, local parsing and accessible read-only result previews. */
(function(){
"use strict";
const root=document.getElementById("tool-app");if(!root)return;
const kind=root.dataset.tool;
const labels={margin:"Margin audit",shopify:"Shopify validation",merge:"Vendor comparison"};
if(!Object.hasOwn(labels,kind))return;
const dom=(tag,cls,txt)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node;};
const button=(text,cls,fn)=>{const b=dom("button",cls,text);b.type="button";b.addEventListener("click",fn);return b;};
const select=(opts,cls)=>{const s=dom("select",cls);for(const [v,name] of opts){const o=dom("option","",name);o.value=v;s.append(o);}return s;};
function label(t,input){const el=dom("label","st-label");el.append(dom("span","",t),input);return el;}
const presets={
 "auto-and-powersports-parts":["Brake pad set","BP-017","Oil filter","OF-290"],
 "marine-supply":["Bilge pump","BP-120","Deck fitting","DF-082"],
 "restaurant-equipment":["Steam pan","PAN-06","Door gasket","GSK-032"],
 "equestrian-and-pet":["Breakaway halter","HLT-08","Grooming brush","BR-029"],
 "janitorial-supply":["Microfiber cloths","MF-012","Squeegee blade","SQ-108"],
 "plumbing-and-tools":["Copper elbow","EL-015","Pipe wrench","PW-120"],
 "bike-shops":["Brake cable","CBL-01","Chain link","LNK-09"],
 "hardware-stores":["Machine screw","SCR-10","Hex washer","WSH-04"],
 "wine-and-spirits":["Sparkling wine 750 mL","BTL-750","Cider 330 mL","CID-330"],
 "shopify-multi-brand-stores":["Cotton tee small","TEE-S","Cotton tee medium","TEE-M"]
};
const p=Object.keys(presets).find(k=>(root.dataset.preset||"").includes(k));
const [title1,sku1,title2,sku2]=presets[p]||["Service filter","FIL-042","Mounting bracket","BRK-016"];
const csvLine=cells=>cells.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(",");
function samples(){
 const headers=["sku","title","case_cost","pack_size","currency"];
 const csv=(name,rows)=>SheetReader.csv(rows.map(csvLine).join("\n"),name);
 const old=csv("Earlier supplier",[headers,[sku1,title1,"60",12,"USD"],[sku2,title2,"32",8,"USD"],["00123","Service kit","12",2,"USD"]]);
 const current=csv("Current supplier",[headers,[sku1,title1,"48",8,"USD"],[sku2,title2,"36",8,"USD"],["123","Service kit","14",2,"USD"]]);
 const store=csv("Store export",[["Variant SKU","Variant Price","currency"],[sku1,"10","USD"],[sku2,"4","USD"],["00123","8","USD"]]);
 if(kind==="margin")return mode.value==="history"?[old,current,store]:[current,store];
 if(kind==="merge"){
  const other=csv("Harbor Wholesale",[headers,[sku1,title1,"66",12,"USD"],[sku2,title2+" large","28",8,"USD"],["00123","Service kit","12",2,"USD"]]);
  return [current,other];
 }
 return [csv("Synthetic Shopify export",[
   ["Handle","Title","Variant SKU","Variant Barcode","Variant Price","Option1 Value"],
   ["service-kit",title1,sku1,"001234567890","10.99","Standard"],
   ["service-kit","",sku2,"1.23E+11","14.99","Large"],
   ["service-kit",title2,sku1,"12345678901","-2","Large"],
   ["filter-refill","\u00a0"+title2,"00123","000123456789","18.50",""],
   ["kit-alert","=EXAMPLE()","123","000123456789","12.00",""]])];
}
const controls=dom("div","st-controls");
let mode=null,target=null,ending=null;
if(kind==="margin"){
  mode=select([["history","Price change · 3 files"],["current","Current margin · 2 files"]],"st-mode");
  target=dom("input","st-target");target.type="number";target.value="35";target.min="0";target.max="99.99";target.step="0.01";
  ending=select([["99","Ends in .99"],["95","Ends in .95"],["cent","Next whole cent"]],"st-ending");
  controls.append(label("Comparison",mode),label("Target gross margin (%)",target),label("Suggested retail",ending));
}
const hint=dom("details","st-notes"),summary=dom("summary","","File format & comparison rules");hint.append(summary);
if(kind==="shopify")hint.append(dom("p","","Use a UTF-8 CSV or an XLSX worksheet with Handle or URL handle, Variant SKU, Variant Barcode, Variant Price and option values. A handle may repeat across distinct variants and image rows. An unusual barcode length signals a source check. No missing digits are reconstructed."));
else hint.append(dom("p","","Match exact text SKUs in a sku or Variant SKU column. Use unit_cost for a price per item, or case_cost plus pack_size for a full case. For a generic cost column, choose its basis below. Use USD prices. If your files include a UOM or unit_of_measure column, use the same selling unit for costs and retail. Feet and yards need conversion before comparing prices. Check the pack and selling unit yourself when your files omit UOM."));
hint.append(dom("p","","Each local file can contain up to 6 MiB, 25,000 data rows, 128 columns and 350,000 cells. Select the worksheet for a multi-sheet XLSX. Store identifiers as text: numeric Excel cells can lose leading zeroes."));
const filebox=dom("div","st-files");
const add=button("Add vendor","st-add",()=>{if(slots.length<8){addSlot("Vendor "+(slots.length+1));add.hidden=slots.length>=8;clearReport();}});
const run=button("Check my files","st-run",()=>check());
const sample=button("Try sample data","st-sample",()=>loadSample());
const actions=dom("div","st-actions");actions.append(run,sample);if(kind==="merge")actions.append(add);
const status=dom("p","st-status");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
const view=dom("div","st-results");
root.classList.add("st-app");root.append(controls,filebox,actions,status,view,hint);
let slots=[],report=null,filter="All",synthetic=false;
function clearReport(){report=null;view.replaceChildren();status.textContent="";}
function addSlot(name){
 const box=dom("div","st-file");const file=dom("input","st-picker");file.type="file";file.accept=".csv,.tsv,.xlsx";file.setAttribute("aria-label",name+" file");
 const sheet=select([],"st-sheet");const sheetLabel=label("Worksheet",sheet);sheetLabel.hidden=true;
 const basis=select([["unknown","Choose for generic cost"],["each","Cost is per item"],["case","Cost is per case"]],"st-basis");const basisLabel=label("Generic cost basis",basis);basisLabel.hidden=true;
 const caption=dom("span","st-caption");box.append(label(name,file),caption,sheetLabel,basisLabel);
 const slot={name,file,sheet,basis,basisLabel,caption,table:null,workbook:null,pending:false,revision:0};slots.push(slot);filebox.append(box);
 function showBasis(){const need=slot.table?.headers.some(h=>/^(cost|supplier price|wholesale price|dealer price|supplier cost|cost price)$/i.test(h.trim().replaceAll("_"," ")));basisLabel.hidden=kind==="shopify"||!need||name==="Store export";}
 async function readSelected(){
   const rev=++slot.revision;slot.pending=true;slot.table=null;clearReport();
   try{
     const table=await slot.workbook.readSheet(sheet.value);if(slot.revision!==rev)return;
     slot.table=table;slot.caption.textContent=table.rows.length+" data rows · "+table.name;showBasis();
   }catch(e){if(slot.revision===rev)status.textContent=e.message||"Could not read worksheet.";}
   finally{if(slot.revision===rev){slot.pending=false;if(slot.table&&slots.every(s=>s.table&&!s.pending))check();}}
 }
 file.addEventListener("change",async()=>{
   if(synthetic){
     // Picking a real file must never compare it to a hidden example.
     for(const s of slots){s.table=null;s.workbook=null;s.revision++;s.caption.textContent="";s.basisLabel.hidden=true;}
     synthetic=false;
   }
   const rev=++slot.revision;slot.pending=true;slot.table=null;slot.workbook=null;sheet.replaceChildren();sheetLabel.hidden=true;basisLabel.hidden=true;clearReport();caption.textContent="";
   try{
     if(!file.files[0])return;
     const w=await SheetReader.open(file.files[0]);if(rev!==slot.revision)return;slot.workbook=w;
     for(const n of w.sheets){const opt=dom("option","",n);opt.value=n;sheet.append(opt);}sheetLabel.hidden=w.sheets.length<2;
     if(w.sheets.length>1){const opt=dom("option","","Choose a worksheet");opt.value="";opt.selected=true;sheet.prepend(opt);caption.textContent="Choose the worksheet to check.";return;}
     await readSelected();
   }catch(e){if(rev===slot.revision)status.textContent=e.message||"Could not read the file.";}
   finally{if(rev===slot.revision)slot.pending=false;}
 });
 sheet.addEventListener("change",()=>{if(sheet.value)readSelected();else{slot.revision++;slot.pending=false;slot.table=null;slot.caption.textContent="Choose the worksheet to check.";clearReport();}});
 basis.addEventListener("change",()=>{if(slots.every(s=>s.table))check();});
}
function resetFiles(){
 for(const slot of slots)slot.revision++;
 slots=[];synthetic=false;clearReport();filebox.replaceChildren();
 const names=kind==="margin"?(mode.value==="history"?["Previous supplier","Current supplier","Store export"]:["Current supplier","Store export"]):kind==="shopify"?["Product export"]:["Vendor 1","Vendor 2"];
 names.forEach(addSlot);add.hidden=false;
}
function loadSample(){
 resetFiles();synthetic=true;const tables=samples();
 tables.forEach((t,i)=>{slots[i].table=t;slots[i].caption.textContent="Example · "+t.name;});check();
}
function results(){
 view.replaceChildren();
 const title=dom("h3","",report.label);const choices=dom("div","st-kpis");choices.setAttribute("aria-label","Filter rows");
 for(const tag of ["All",...report.tags]){
   const count=tag==="All"?report.rows.length:report.rows.filter(r=>r.tags.includes(tag)).length;
   const b=button(tag+"  "+count,"st-filter",()=>{filter=tag;results();view.querySelector('[aria-pressed="true"]')?.focus();});
   b.setAttribute("aria-pressed",String(filter===tag));choices.append(b);
 }
 const eligible=filter==="All"?report.rows:report.rows.filter(r=>r.tags.includes(filter));const visible=eligible.slice(0,report.limit);
 const count=dom("p","st-summary","Showing "+visible.length+" of "+eligible.length+" matching rows.");
 view.append(title,choices,count);if(!visible.length)return;
 const scroll=dom("div","st-scroll");scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label",report.label+" table, scroll horizontally for all columns");
 const table=dom("table","st-table");const head=table.createTHead().insertRow();
 report.cols.forEach(col=>{const th=dom("th","",col);th.scope="col";head.append(th);});
 const body=table.createTBody();visible.forEach(r=>{const tr=body.insertRow();r.cells.forEach((value,i)=>{const td=tr.insertCell();td.textContent=value;if(r.best?.includes(i))td.className="st-best";});});
 scroll.append(table);view.append(scroll);
}
function check(){
 clearReport();
 if(slots.some(s=>s.pending)){status.textContent="Reading the selected file…";return;}
 if(slots.some(s=>!s.table)){status.textContent="Choose each required file and worksheet, or try the sample data.";return;}
 try{
   const tables=slots.map(s=>s.table),settings={bases:slots.map(s=>s.basis.value),target:target?.value,ending:ending?.value};
   report=kind==="shopify"?SheetTools.shopify(tables[0]):SheetTools[kind](tables,settings);filter="All";results();
   status.textContent=(synthetic?"Synthetic sample":"Local files")+" · "+tables.length+" "+(tables.length===1?"sheet":"sheets")+" checked.";
 }catch(e){status.textContent=e.message||"The selected columns could not be compared.";}
}
mode?.addEventListener("change",()=>{const sampleWasOn=synthetic;resetFiles();if(sampleWasOn)loadSample();});
target?.addEventListener("input",()=>{if(slots.every(s=>s.table))check();});ending?.addEventListener("change",()=>{if(slots.every(s=>s.table))check();});
resetFiles();
})();
