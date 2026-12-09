/* Local-only delimited text and SpreadsheetML reader. No files leave this page. */
(function () {
  "use strict";
  const MAX_FILE = 6 * 1024 * 1024, MAX_XML = 20 * 1024 * 1024;
  const MAX_ROWS = 25000, MAX_COLS = 128, MAX_CELLS = 350000;
  const utf8 = () => new TextDecoder("utf-8", {fatal:true});
  function decodeCSV(bytes) {
    const utf16le=bytes[0]===0xff && bytes[1]===0xfe;
    const utf16be=bytes[0]===0xfe && bytes[1]===0xff;
    if(!utf16le&&!utf16be&&bytes.includes(0))throw Error("Export CSV as UTF-8 or UTF-16 with a byte-order mark.");
    const decoded=new TextDecoder(utf16le?"utf-16le":utf16be?"utf-16be":"utf-8",{fatal:true}).decode(bytes);
    if(decoded.includes("\u0000"))throw Error("Export CSV as UTF-8 or UTF-16 with a byte-order mark.");
    return decoded;
  }
  const cell = (text, kind="text") => ({text,kind});
  function finish(lines, name) {
    const first=lines.findIndex(r=>r.cells.some(c=>c && c.text.trim()!==""));
    if(first<0) throw Error("The sheet is empty.");
    const header=lines[first].cells;
    if(header.some(c=>c && c.kind==="formula")) throw Error("Use plain text headers.");
    const headers=Array.from(header,c=>c ? c.text : "");
    const rows=lines.slice(first+1).filter(r=>r.cells.some(c=>c && c.text!==""));
    if(!rows.length) throw Error("The sheet has a header but no data rows.");
    if(rows.some(r=>r.cells.slice(headers.length).some(c=>c && c.text!==""))) throw Error("A row extends beyond its headers. Check the delimiter and column labels.");
    return {name,headers,rows};
  }
  function* csvRecords(text,separator,firstLine) {
    let row=[],field="",quoted=false,closed=false,physical=firstLine,start=firstLine,total=0,rowCount=0;
    function pushCell(){ if(row.length>=MAX_COLS || ++total>MAX_CELLS) throw new RangeError("The sheet exceeds the browser column or cell limit."); row.push(cell(field)); field=""; closed=false; }
    function finishRow(){
      pushCell();
      if(++rowCount>MAX_ROWS+1)throw new RangeError("Use a sheet of 25,000 data rows or fewer.");
      const record={line:start,cells:row};
      row=[];
      return record;
    }
    for(let i=0;i<text.length;i++){
      const c=text[i],eol=c==="\r"||c==="\n",crlf=c==="\r"&&text[i+1]==="\n";
      if(quoted) {
        if(c==='"') {if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}
        else{field+=c;if(eol){if(crlf){field+="\n";i++;}physical++;}}
      } else if(c===separator){pushCell();}
      else if(eol){yield finishRow();if(crlf)i++;start=++physical;}
      else if(closed){throw Error("Invalid CSV quoting near line "+physical+".");}
      else if(c==='"'){if(field)throw Error("Unexpected quote near line "+physical+".");quoted=true;}
      else {field+=c;}
    }
    if(quoted) throw Error("CSV ends inside a quoted field.");
    if(row.length||field||closed)yield finishRow();
  }
  const separators=[",",";","\t"];
  function inferSeparator(text) {
    const possible=[];
    for(const separator of separators){
      const records=csvRecords(text,separator,1);
      try {
        let header=records.next();
        while(!header.done&&!header.value.cells.some(c=>c.text.trim()))header=records.next();
        if(!header.done&&header.value.cells.length>1)
          possible.push({separator,width:header.value.cells.length,records});
      } catch(error) {
        if(error instanceof RangeError)throw error;
        // A quote placement can invalidate only this interpretation.
      }
    }
    if(possible.length<2)return possible[0]?.separator??",";
    const consistent=possible.filter(({records,width})=>{
      let matching=0;
      try {
        for(const record of records){
          if(!record.cells.some(c=>c.text.trim()))continue;
          if(record.cells.length!==width)return false;
          if(++matching===8)break;
        }
      } catch { return false; }
      return matching>0;
    });
    if(consistent.length===1)return consistent[0].separator;
    throw Error("Ambiguous CSV separator. Add sep=, or sep=; as the first line, or save tab-separated data as .tsv.");
  }
  function csv(text,name="CSV") {
    if(text.charCodeAt(0)===0xfeff)text=text.slice(1);
    if(text.includes("\0"))throw Error("Use text CSV without binary content.");
    let firstLine=1,separator;
    const directive=/^(?:"sep=([^\r\n])"|sep=([^\r\n]))(?:\r\n|\r|\n|$)/i.exec(text);
    if(directive){
      separator=directive[1]??directive[2];
      if(!separators.includes(separator))throw Error("Unsupported Excel separator. Use a comma, semicolon or tab.");
      text=text.slice(directive[0].length);
      firstLine=2;
    }else if(/^"?sep=[^,;\t\r\n]*(?:\r\n|\r|\n|$)/i.test(text))
      throw Error("Invalid Excel separator directive. Put sep=, or sep=; alone on the first line.");
    else if(/\.tsv$/i.test(name))separator="\t";
    else separator=inferSeparator(text);
    return finish(Array.from(csvRecords(text,separator,firstLine)),name);
  }

  function zip(bytes) {
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
    let end=bytes.length-22;
    for(;end>=Math.max(0,bytes.length-65557);end--)if(u32(end)===0x06054b50 && end+22+u16(end+20)===bytes.length)break;
    if(end<0||u32(end)!==0x06054b50||u16(end+4)||u16(end+6)) throw Error("Choose a standard unencrypted XLSX workbook.");
    const count=u16(end+10),entries=new Map(); let at=u32(end+16),expanded=0;
    if(count>1000 || at+u32(end+12)>end)throw Error("Workbook package exceeds the browser limit.");
    for(let j=0;j<count;j++){
      if(at+46>end||u32(at)!==0x02014b50)throw Error("Invalid XLSX directory.");
      const flags=u16(at+8),method=u16(at+10),compressed=u32(at+20),size=u32(at+24);
      const length=u16(at+28),extra=u16(at+30),comment=u16(at+32),offset=u32(at+42);
      const next=at+46+length+extra+comment;
      if(next>end || (flags&1) || (expanded+=size)>50*1024*1024)throw Error("Workbook is encrypted, oversized or incomplete.");
      const name=utf8().decode(bytes.subarray(at+46,at+46+length));
      if(entries.has(name)||name.includes("\\")||name.split("/").includes(".."))throw Error("Invalid workbook member name.");
      entries.set(name,{method,compressed,size,offset});at=next;
    }
    async function read(name) {
      const e=entries.get(name);
      if(!e||e.size>MAX_XML||e.offset+30>end||u32(e.offset)!==0x04034b50)throw Error("Missing or oversized workbook component.");
      const start=e.offset+30+u16(e.offset+26)+u16(e.offset+28);
      if(start+e.compressed>end)throw Error("Truncated workbook component.");
      let data=bytes.subarray(start,start+e.compressed);
      if(e.method===8){
        const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const chunks=[];let n=0;
        try{
          for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>e.size||n>MAX_XML){await reader.cancel();throw Error("Unexpected expanded workbook size.");}chunks.push(value);}
        }finally{reader.releaseLock();}
        data=new Uint8Array(n);let pos=0;for(const a of chunks){data.set(a,pos);pos+=a.length;}
      } else if(e.method!==0)throw Error("Unsupported workbook compression.");
      if(data.length!==e.size)throw Error("Incomplete workbook data.");
      const xml=utf8().decode(data);
      if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("External declarations are unsupported.");
      const doc=new DOMParser().parseFromString(xml,"application/xml");
      if(doc.getElementsByTagName("parsererror").length)throw Error("Invalid workbook XML.");
      return doc;
    }
    return {entries,read};
  }
  const children=(node,tag)=>Array.from(node.children).filter(x=>x.localName===tag);
  const descendants=(node,tag)=>Array.from(node.getElementsByTagNameNS("*",tag));
  function richString(node) {
    return Array.from(node.children).map(x=>x.localName==="t"?x.textContent:x.localName==="r"?children(x,"t").map(y=>y.textContent).join(""):"").join("");
  }
  function resolveMember(from,target) {
    if(!target||target.includes("\\")||/^[A-Za-z]+:/.test(target))throw Error("Unsupported workbook relationship.");
    const parts=(target.startsWith("/")?[]:from.split("/").slice(0,-1));
    for(const part of target.split("/")){if(!part||part===".")continue;if(part===".."){if(!parts.length)throw Error("Invalid worksheet path.");parts.pop();}else parts.push(part);}
    return parts.join("/");
  }
  async function workbook(bytes, filename) {
    const archive=zip(bytes),book="xl/workbook.xml";
    const doc=await archive.read(book),relations=await archive.read("xl/_rels/workbook.xml.rels");
    const rels=new Map(descendants(relations,"Relationship").filter(r=>r.getAttribute("TargetMode")!=="External").map(r=>[r.getAttribute("Id"),{path:resolveMember(book,r.getAttribute("Target")),type:r.getAttribute("Type")||""}]));
    const sheets=descendants(doc,"sheet").map(s=>{const attr=Array.from(s.attributes).find(a=>a.localName==="id");const rel=rels.get(attr?.value);return rel?.type.endsWith("/worksheet") ? {name:s.getAttribute("name"),path:rel.path}:null;}).filter(Boolean);
    if(!sheets.length)throw Error("No worksheets found.");
    const sharedRel=[...rels.values()].find(r=>r.type.endsWith("/sharedStrings"));
    const shared=sharedRel?descendants(await archive.read(sharedRel.path),"si").map(richString):[];
    async function readSheet(name) {
      const sheet=sheets.find(s=>s.name===name);if(!sheet)throw Error("Select an existing worksheet.");
      const xml=await archive.read(sheet.path);
      const records=[];let n=0,previous=0;
      for(const r of descendants(xml,"row")){
        const line=Number(r.getAttribute("r")||previous+1);
        if(!Number.isSafeInteger(line)||line<=previous||records.length>MAX_ROWS)throw Error("Unsupported row order or too many data rows.");
        previous=line;const cells=[];
        for(const c of children(r,"c")){
          const ref=c.getAttribute("r"),match=ref&&/^([A-Z]+)(\d+)$/.exec(ref);
          if(ref&&(!match||Number(match[2])!==line))throw Error("Invalid worksheet cell address.");
          const col=match?[...match[1]].reduce((k,ch)=>26*k+ch.charCodeAt(0)-64,0)-1:cells.length;
          if(col<0||col>=MAX_COLS||++n>MAX_CELLS||cells[col])throw Error("Unexpected or oversized worksheet range.");
          const t=c.getAttribute("t")||"n", value=children(c,"v")[0]?.textContent??"",formula=children(c,"f")[0];
          if(formula)cells[col]=cell("="+formula.textContent,"formula");
          else if(t==="s"){
            if(!/^\d+$/.test(value)||Number(value)>=shared.length)throw Error("Invalid shared string index.");
            cells[col]=cell(shared[Number(value)]);
          } else if(t==="inlineStr")cells[col]=cell(children(c,"is")[0]?richString(children(c,"is")[0]):"");
          else if(t==="str")cells[col]=cell(value);
          else cells[col]=cell(value,t==="n"?"numeric":"typed");
        }records.push({line,cells});
      }
      return finish(records,filename+" / "+sheet.name);
    }
    return {sheets:sheets.map(s=>s.name),readSheet};
  }
  async function open(file) {
    if(!file||file.size>MAX_FILE)throw Error("Choose a file of 6 MiB or less.");
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(/\.xlsx$/i.test(file.name)) return workbook(bytes,file.name);
    if(!/\.(?:csv|tsv)$/i.test(file.name))throw Error("Choose a CSV, TSV or XLSX file.");
    const table=csv(decodeCSV(bytes),file.name);return {sheets:["CSV"],readSheet:async()=>table};
  }
  const api={csv,open,decodeCSV};globalThis.SheetReader=api;if(typeof module==="object"&&module.exports)module.exports=api;
})();
