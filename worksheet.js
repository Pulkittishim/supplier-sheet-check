/* A shared local workbench for a named distributor quote or a POS export. */
(() => {
  "use strict";
  const root=document.getElementById("mini-app");
  if (!root) return;
  const mode=root.dataset.mini;
  const preset=JSON.parse(document.getElementById("mini-preset").textContent);
  const node=(tag,text,cls) => {
    const n=document.createElement(tag);
    if (text!==undefined) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  };
  const action=(text,type="button")=>{
    const b=node("button",text);
    b.type=type;
    return b;
  };
  const label=(title,control)=>{
    const el=node("label");
    el.append(node("span",title),control);
    return el;
  };
  const form=node("form",undefined,"mini-form worksheet");
  const result=node("output",undefined,"mini-result"); result.setAttribute("aria-live","polite");
  const paint=(lines,ok=true)=>{
    const first=node(ok?"strong":"span",lines[0]);
    result.dataset.state=ok?"ready":"error";
    result.replaceChildren(first,...lines.slice(1,61).map(s=>node("span",s)));
    if(lines.length>61) result.append(node("span","Showing the first 60 details. Split the sheet to inspect the remaining rows."));
  };
  if (mode.startsWith("dist-")) {
    const fields=node("div",undefined,"mini-fields");
    for (const f of preset.fields) {
      const input=node("input");input.name=f.key;input.value=f.value;input.maxLength=160;
      input.autocomplete="off";if (/^\d+(\.\d+)?$/.test(f.value)) input.inputMode="decimal";
      fields.append(label(f.label,input));
    }
    const calculate=()=>{
      try {paint(DistributorChecks.evaluate(mode,Object.fromEntries(new FormData(form))));}
      catch(err) {paint([err.message],false);}
    };
    form.append(fields,action("Calculate","submit"),result);
    form.addEventListener("submit",e=>{e.preventDefault();calculate();});
    root.append(form);calculate();return;
  }
  const evaluator=mode==="pdf-review"?PDFReview:POSChecks;
  const text=node("textarea");text.name="csv";text.value=preset.csv;text.rows=6;text.spellcheck=false;text.maxLength=2000000;
  const file=node("input");file.type="file";file.accept=".csv,.tsv,.xlsx";file.name="local_sheet";
  const sheet=node("select");const sheetLabel=label("Worksheet",sheet);sheetLabel.hidden=true;
  const source=node("p","Editing the sample CSV.","sheet-source");source.setAttribute("role","status");
  const inputs=node("div",undefined,"worksheet-inputs");
  const reset=action("Restore example");reset.className="reset-example";
  const buttons=node("div",undefined,"actions");buttons.append(action("Check rows","submit"),reset);
  inputs.append(label("Paste or edit CSV",text),label("Or open a local CSV, TSV or XLSX",file),sheetLabel);
  let generation=0,book=null;
  async function render() {
    // The file-change handler owns the pending read. Rechecking cannot supersede it.
    if(file.files.length&&!book)return;
    const ticket=++generation;
    try {
      const table=book?await book.readSheet(sheet.value):SheetReader.csv(text.value);
      if(ticket!==generation)return;
      const lines=evaluator.evaluate(mode,table);paint(lines);
      source.textContent=book?"Checking "+table.name+" locally.":"Checking the editable CSV locally.";
    } catch(err) {if(ticket===generation) paint([err.message],false);}
  }
  function useText() {
    ++generation;book=null;file.value="";sheet.replaceChildren();sheetLabel.hidden=true;
    source.textContent="Editing CSV. Choose Check rows to update the result.";
    result.replaceChildren();result.dataset.state="dirty";
  }
  text.addEventListener("input",useText);
  file.addEventListener("change",async()=>{
    const ticket=++generation;book=null;sheet.replaceChildren();sheetLabel.hidden=true;result.replaceChildren();
    if (!file.files[0]) {await render();return;}
    result.dataset.state="loading";
    source.textContent="Opening file on this device…";
    try {
      const opened=await SheetReader.open(file.files[0]);
      if(ticket!==generation)return;
      book=opened;
      for (const name of book.sheets) sheet.append(new Option(name,name));
      sheetLabel.hidden=book.sheets.length<2;
      await render();
    } catch(err) {if(ticket===generation){source.textContent="File could not be checked.";paint([err.message],false);}}
  });
  sheet.addEventListener("change",render);
  reset.addEventListener("click",()=>{useText();text.value=preset.csv;render();});
  form.addEventListener("submit",e=>{e.preventDefault();render();});
  form.append(inputs,buttons,source,result);root.append(form);render();
})();
