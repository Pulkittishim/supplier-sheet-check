/* Catalog checks use exact fractions. Round only when displaying an amount. */
(function(){
"use strict";
const textCell={text:"",kind:"text"};
const group=(names)=>names.split("|");
const fields={
 sku:group("sku|variant sku|product sku|item number|part number|vendor sku|supplier sku|item code"),
 barcode:group("barcode|variant barcode|upc|gtin|ean|gtin upc ean isbn jan or other"),
 title:group("title|product title|product name|name|description"),
 handle:group("handle|url handle|product handle"),
 caseCost:group("case cost|case price|pack cost|pack price|carton cost"),
 eachCost:group("unit cost|each cost|cost per unit|cost per item|variant cost"),
 genericCost:group("cost|supplier price|wholesale price|dealer price|supplier cost|cost price"),
 pack:group("pack|pack size|case pack|units per case|units per pack|case quantity|case qty|pack qty"),
 retail:group("retail price|variant price|selling price|price|retail|regular price"),
 currency:group("currency|currency code|cost currency"),
 uom:group("uom|u o m|unit of measure|unit of measurement|selling uom|selling unit of measure"),
 image:group("image src|product image url|image url|variant image url"),
 options:[1,2,3].map(n=>group("option"+n+" value|option "+n+" value"))
};
const norm=s=>s.trim().toLowerCase().replace(/[\s_\-\/()]+/g," ").trim();
const asciiDecimal=/^(?:\d+(?:\.\d{1,8})?|\.\d{1,8})$/;
const exp=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+$/;
const sensitive=s=>/^[\s\ufeff]*[=+\-@]/u.test(s)||/^[\p{Zs}\ufeff]*[\t\r\n]/u.test(s);
const unusual=s=>/[\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(s) || s!==s.trim();
const rat=(n,d=1n)=>({n,d});
const cmp=(a,b)=>a.n*b.d===b.n*a.d?0:a.n*b.d>b.n*a.d?1:-1;
const sub=(a,b)=>rat(a.n*b.d-b.n*a.d,a.d*b.d);
const div=(a,b)=>rat(a.n*b.d,a.d*b.n);
const mul=(a,b)=>rat(a.n*b.n,a.d*b.d);
function amount(c){
 if(!c||!["text","numeric"].includes(c.kind))return null;
 const s=c.text.trim().replace(/^\$/,"");if(s.length>22||!asciiDecimal.test(s))return null;
 const [a,b=""]=s.split(".");return rat(BigInt((a||"0")+b),10n**BigInt(b.length));
}
function fixed(fr,places){
 if(!fr)return "—";
 const sign=fr.n<0n?"−":"",scale=10n**BigInt(places), abs=fr.n<0n?-fr.n:fr.n;
 const rounded=((abs*scale*2n+fr.d)/(2n*fr.d)).toString().padStart(places+1,"0");
 return sign+(places?rounded.slice(0,-places)+"."+rounded.slice(-places):rounded);
}
const money=f=>f?"$"+fixed(f,2):"—";
const unit=f=>f?"$"+fixed(f,4):"—";
const percent=f=>f?fixed(f,2)+"%":"—";
const unitNames=new Map();
for(const aliases of [
 ["ea","each","unit","units","pc","pcs","piece","pieces"],["ft","foot","feet"],["yd","yard","yards"],
 ["in","inch","inches"],["m","meter","meters","metre","metres"],["cm","centimeter","centimetre"],
 ["lb","lbs","pound","pounds"],["kg","kilogram","kilograms"],["g","gram","grams"],
 ["oz","ounce","ounces"],["fl oz","fluid ounce","fluid ounces"],["l","liter","liters","litre","litres"],
 ["ml","milliliter","milliliters","millilitre","millilitres"]
])for(const alias of aliases)unitNames.set(alias,aliases[0]);
function sameSellingUnit(entries){
 const rows=entries.filter(Boolean);
 if(rows.every(r=>r.uom===undefined))return true;
 return Boolean(rows[0]?.uom && rows.every(r=>r.uom===rows[0].uom));
}
function withUnit(value,row){
 if(value==="—"||row?.uom===undefined)return value;
 return value+" / "+(row.uom||"unconfirmed unit");
}
function column(headers,aliases){
 const matches=headers.flatMap((h,i)=>aliases.includes(norm(h))?[i]:[]);
 if(matches.length>1)throw Error("Multiple columns match “"+aliases[0]+"”. Rename the extra column to make the mapping explicit.");
 return matches[0]??-1;
}
function columns(table,keys){
 const out={};for(const key of keys)out[key]=column(table.headers,fields[key]);return out;
}
const at=(r,i)=>r?.cells[i]||textCell;
const neutral=s=>s.trim().toUpperCase().replace(/^0+(?=\d+$)/,"");
function idRisks(c){
 if(!c.text.trim())return ["Missing SKU"];
 if(c.kind!=="text")return [c.kind==="formula"?"Formula SKU":"Numeric or typed SKU; original digits unverified"];
 if(sensitive(c.text))return ["Formula-like SKU"];
 if(exp.test(c.text.trim()))return ["Scientific-notation SKU"];
 if(unusual(c.text))return ["Whitespace in SKU"];
 return [];
}
function sellingUnits(cell){
 if(!["text","numeric"].includes(cell.kind))return null;
 const raw=cell.text.trim();
 if(/^[1-9]\d{0,7}$/.test(raw))return BigInt(raw);
 // Eaches are countable. Weights, volumes and unlabelled dimensions need confirmation.
 const single=/^(?:case\s+of\s+)?([1-9]\d{0,7})\s*(?:ea(?:ch)?|units?|pcs|pieces)(?:\s*\/\s*(?:cs|case))?$/i.exec(raw);
 if(single)return BigInt(single[1]);
 const nested=/^([1-9]\d{0,3})\s*(?:(?:packs?|inners?|boxes)\s*(?:of|[x×])|[x×])\s*([1-9]\d{0,3})\s*(?:ea(?:ch)?|units?|pcs|pieces)$/i.exec(raw);
 return nested?BigInt(nested[1])*BigInt(nested[2]):null;
}
function offer(c,r,basis,flags){
 const hasUSD=c.currency<0 || at(r,c.currency).text.trim().toUpperCase()==="USD";
 if(!hasUSD){flags.push("Currency missing or outside USD");return {cost:null,pack:null};}
 const choices=[["each",c.eachCost],["case",c.caseCost],[basis||"unknown",c.genericCost]].filter(([,i])=>i>=0&&at(r,i).text!=="");
 let pack=null;
 if(c.pack>=0&&at(r,c.pack).text!==""){
   pack=sellingUnits(at(r,c.pack));
   if(!pack)flags.push("Invalid pack quantity");
 }
 if(choices.length!==1){flags.push(choices.length?"Conflicting cost columns":"Missing cost");return {cost:null,pack};}
 const [mode,i]=choices[0],price=amount(at(r,i));
 if(!price){flags.push("Invalid cost");return {cost:null,pack};}
 if(mode==="unknown"||mode==="case"&&!pack){flags.push(mode==="unknown"?"Choose the generic cost basis":"Case cost needs a valid pack");return {cost:null,pack};}
 if(flags.length)return {cost:null,pack};
 return {cost:mode==="case"?div(price,rat(pack)):price,pack};
}
function indexTables(tables,roles,settings={}){
 const skus=new Map(),families=new Map();let serial=0;
 tables.forEach((table,file)=>{
  const pos=columns(table,["sku","title","currency","uom","retail","caseCost","eachCost","genericCost","pack"]);
  if(pos.sku<0)throw Error(table.name+" needs a SKU, Variant SKU or Part Number header.");
  if(roles[file]==="store"&&pos.retail<0)throw Error(table.name+" needs a retail_price or Variant Price column.");
  if(roles[file]!=="store"&&[pos.caseCost,pos.eachCost,pos.genericCost].every(i=>i<0))throw Error(table.name+" needs unit_cost, case_cost or cost.");
  for(const row of table.rows){
    const skuCell=at(row,pos.sku),sku=skuCell.text;
    const key=sku||Symbol("empty"+ ++serial);
    if(!skus.has(key))skus.set(key,{sku,files:Array.from(tables,()=>[]),idFlags:new Set()});
    const entry=skus.get(key);idRisks(skuCell).forEach(f=>entry.idFlags.add(f));
    if(sku){const k=neutral(sku);if(!families.has(k))families.set(k,new Set());families.get(k).add(sku);}
    const flags=[];
    const x={line:row.line,title:at(row,pos.title).text.trim(),flags};
    if(pos.uom>=0){
      const cell=at(row,pos.uom);
      x.uom=cell.kind==="text"?unitNames.get(cell.text.trim().toLowerCase())||"":"";
      if(!x.uom)flags.push("Confirm the missing or unrecognized unit of measure");
    }
    if(roles[file]==="store"){
      x.retail=amount(at(row,pos.retail));
      if(pos.currency>=0&&at(row,pos.currency).text.trim().toUpperCase()!=="USD"){x.retail=null;flags.push("Currency missing or outside USD");}
      if(!x.retail||x.retail.n===0n){x.retail=null;flags.push("Invalid or zero retail");}
    }else{
      const caseBased=at(row,pos.caseCost).text!=="" || (settings.bases?.[file]==="case" && at(row,pos.genericCost).text!=="");
      if(caseBased && x.uom && x.uom!=="ea")flags.push("Confirm how the case count maps to the measured selling unit");
      Object.assign(x,offer(pos,row,settings.bases?.[file],flags));
    }
    entry.files[file].push(x);
  }
 });
 for(const entry of skus.values()){
  if(entry.sku&&families.get(neutral(entry.sku)).size>1)entry.idFlags.add("Ambiguous SKU (case, spaces or leading zeroes)");
  if(entry.files.some(a=>a.length>1))entry.idFlags.add("Duplicate SKU within a file");
 }
 return [...skus.values()];
}
function targetPrice(cost,target,ending){
 if(!cost||!target||target.n<0n||cmp(target,rat(100n))>=0)return null;
 const required=div(cost,sub(rat(1n),div(target,rat(100n))));
 const cents=(100n*required.n+required.d-1n)/required.d;
 if(!["95","99"].includes(ending))return rat(cents,100n);
 const e=BigInt(ending);let c=cents/100n*100n+e;if(c<cents)c+=100n;return rat(c,100n);
}
function margin(tables,settings={}){
 if(![2,3].includes(tables.length))throw Error("Choose either two or three sheets.");
 const historical=tables.length===3,roles=historical?["previous","current","store"]:["current","store"];
 const target=amount({text:String(settings.target??"35"),kind:"text"});
 if(!target||cmp(target,rat(100n))>=0)throw Error("Enter a target gross margin from 0 up to 100 percent, excluding 100.");
 const rows=indexTables(tables,roles,settings).map(entry=>{
   const flags=[...entry.idFlags],quarantine=flags.length>0;
   const now=entry.files[historical?1:0][0],then=historical?entry.files[0][0]:null,store=entry.files.at(-1)[0];
   for(const [i,list] of entry.files.entries()){
     if(!list.length)flags.push("Missing "+roles[i]+" row");
     else for(const f of new Set(list.flatMap(x=>x.flags)))flags.push(roles[i]+": "+f);
   }
   const current=quarantine?null:now?.cost, old=quarantine?null:then?.cost, price=quarantine?null:store?.retail;
   const sameRetail=sameSellingUnit([now,store]), sameHistorical=sameSellingUnit([then,now]);
   if(!sameRetail||!sameHistorical)flags.push("Confirm equivalent units of measure across files");
   const gm=price&&current&&sameRetail?mul(div(sub(price,current),price),rat(100n)):null;
   const change=old&&current&&sameHistorical?sub(current,old):null;
   const pp=price&&change&&sameRetail?mul(div(change,price),rat(100n)):null;
   const tags=new Set();
   if(flags.length)tags.add("Review");
   if(then?.pack&&now?.pack&&then.pack!==now.pack&&!quarantine){flags.push("Pack changed "+then.pack+" → "+now.pack);tags.add("Pack change");}
   if(change?.n>0n){flags.push("Unit cost rose "+unit(change));tags.add("Cost increase");}
   if(gm&&cmp(gm,target)<0){flags.push("Below target");tags.add("Below target");}
   if(pp?.n>0n)flags.push("Margin falls "+fixed(pp,2)+" pp at current retail");
   const suggested=sameRetail?targetPrice(current,target,settings.ending||"99"):null;
   if(!flags.length)flags.push("No issue in available checks");
   return {id:entry.sku||"(blank)",tags:[...tags],risk:(quarantine?5:gm?.n<0n?4:tags.has("Cost increase")?3:tags.has("Review")?2:tags.size?1:0),change,gm,
     cells:[entry.sku||"(blank)",flags.join(" · "),...(historical?[withUnit(unit(old),then)]:[]),withUnit(unit(current),now),withUnit(money(price),store),percent(gm),withUnit(money(suggested),now),entry.files.map(list=>list.map(r=>r.line).join(",")||"—").join(" / ")]};
 });
 rows.sort((a,b)=>b.risk-a.risk||(a.gm&&b.gm?cmp(a.gm,b.gm):0)||a.id.localeCompare(b.id));
 return {cols:["SKU","Findings",...(historical?["Old / unit"]:[]),"New / unit","Retail","Gross margin","Suggested retail","Rows · "+roles.join(" / ")],rows,tags:["Review","Cost increase","Below target",...(historical?["Pack change"]:[])],limit:15,label:"Priority rows"};
}
function merge(tables,settings={}){
 if(tables.length<2||tables.length>8)throw Error("Choose two to eight vendor sheets.");
 const rows=indexTables(tables,tables.map(()=>"vendor"),settings).map(e=>{
   const flags=[...e.idFlags],quarantine=flags.length>0;
   const vendors=e.files.map(a=>a[0]);
   vendors.forEach((v,i)=>{if(v)for(const f of v.flags)flags.push("Vendor "+(i+1)+": "+f);});
   const titles=new Set(vendors.map(v=>v?.title.toLowerCase()).filter(Boolean));
   if(titles.size>1)flags.push("Title conflict; confirm equivalent items");
   const sameUnit=sameSellingUnit(vendors);
   if(!sameUnit)flags.push("Confirm equivalent units of measure before ranking");
   const packs=new Set(vendors.map(v=>v?.pack).filter(Boolean));
   if(packs.size>1)flags.push("Pack quantities differ");
   const good=quarantine||titles.size>1||!sameUnit?[]:vendors.flatMap((v,i)=>v?.cost?[{i,cost:v.cost}]:[]);
   if(good.length>1&&good.some(v=>cmp(v.cost,good[0].cost)!==0))flags.push("Unit prices differ");
   const allComparable=good.length>=2&&good.length===vendors.filter(Boolean).length;
   const low=allComparable?good.reduce((best,v)=>cmp(best,v.cost)<=0?best:v.cost,good[0].cost):null;
   const lows=good.filter(v=>low&&cmp(v.cost,low)===0).map(v=>v.i);
   if(!low&&!flags.length)flags.push("Fewer than two comparable quotes");
   return {id:e.sku,tags:flags.length?["Review"]:[],best:lows.map(i=>i+1),risk:quarantine?3:flags.length?2:0,
     cells:[e.sku||"(blank)",...vendors.map(v=>!v?"—":quarantine?"Review SKU":withUnit(unit(v.cost),v)),low?lows.map(i=>tables[i].name).join(" + "):"—",flags.join(" · ")||"Comparable",e.files.map(l=>l.map(v=>v.line).join(",")||"—").join(" / ")]};
 });
 rows.sort((a,b)=>b.risk-a.risk||a.id.localeCompare(b.id));
 return {cols:["SKU",...tables.map(t=>t.name+" / unit"),"Lowest comparable quote","Checks","Source rows"],rows,tags:["Review"],limit:25,label:"Vendor comparison"};
}
function shopify(table) {
 const pos=columns(table,["sku","handle","title","barcode","retail","image"]);
 const opts=fields.options.map(a=>column(table.headers,a));
 if([pos.handle,pos.sku,pos.barcode].every(x=>x<0))throw Error("Include at least one SKU, Handle or Barcode column.");
 const ids=new Map(),handles=new Map(),numericKeys=new Map(),barcodeForms=new Map();
 for(const row of table.rows){
  const sku=at(row,pos.sku).text,handle=at(row,pos.handle).text,barcode=at(row,pos.barcode).text;
  if(/^\d+$/.test(barcode)){const k=neutral(barcode);if(!barcodeForms.has(k))barcodeForms.set(k,new Set());barcodeForms.get(k).add(barcode);}
  if(sku){ids.set(sku,(ids.get(sku)||0)+1);if(/^\d+$/.test(sku)){const k=neutral(sku);if(!numericKeys.has(k))numericKeys.set(k,new Set());numericKeys.get(k).add(sku);}}
  if(handle){if(!handles.has(handle))handles.set(handle,new Map());const op=JSON.stringify(opts.map(i=>at(row,i).text));
    if(!at(row,pos.image).text||sku||at(row,pos.retail).text){const group=handles.get(handle);group.set(op,(group.get(op)||0)+1);}}
 }
 const rows=table.rows.map(r=>{
  const sku=at(r,pos.sku),bar=at(r,pos.barcode),handle=at(r,pos.handle),pr=at(r,pos.retail),flags=[],tags=new Set();
  const flag=(tag,msg)=>{tags.add(tag);flags.push(msg);};
  const imageOnly=at(r,pos.image).text&&!sku.text&&!bar.text&&!pr.text;
  const values=r.cells;
  const injections=values.flatMap((v,i)=>v&&(sensitive(v.text)||v.kind==="formula")?[table.headers[i]||"column "+(i+1)]:[]);
  if(injections.length)flag("Unsafe cell","Formula-like cell in "+injections.join(", "));
  const spaces=values.flatMap((v,i)=>v&&unusual(v.text)?[table.headers[i]||"column "+(i+1)]:[]);
  if(spaces.length)flag("Whitespace","Whitespace in "+spaces.join(", "));
  if(sku.text && sku.kind!=="text")flag("Identity","Typed SKU; source digits unverified");
  if(sku.text && exp.test(sku.text.trim()))flag("Identity","Scientific-notation SKU");
  if(sku.text && ids.get(sku.text)>1)flag("Identity","Duplicate exact SKU");
  if(sku.text && numericKeys.get(neutral(sku.text))?.size>1)flag("Identity","Possible leading-zero SKU collision");
  if(pos.sku>=0&&!sku.text&&!imageOnly)flag("Identity","Missing SKU");
  if(pos.handle>=0&&!handle.text.trim()&&!imageOnly)flag("Handle","Missing handle");
  const op=JSON.stringify(opts.map(i=>at(r,i).text));
  if(!imageOnly&&handle.text&&handles.get(handle.text)?.get(op)>1)flag("Handle","Repeated handle with identical or absent option values");
  if(bar.text){
    const b=bar.text.trim();
    if(barcodeForms.get(neutral(b))?.size>1)flag("Identity","Barcode forms differ only by leading zeroes; verify the source");
    if(exp.test(b))flag("Identity","Scientific-notation barcode; recover from source");
    else if(bar.kind!=="text")flag("Identity","Typed barcode; leading zeroes may be lost");
    else if(/^\d+$/.test(b)&&![8,12,13,14].includes(b.length))flag("Identity","Nonstandard GTIN length; verify original digits");
    else if(!/^\d+$/.test(b))flag("Identity","Non-numeric barcode; confirm intended identifier");
  }
  if(pos.retail>=0&&!imageOnly&&(!amount(pr)||pr.text.trim()===""))flag("Price","Missing or invalid nonnegative price");
  const clean=(v,id=false)=>{
    if(!v.text)return "—";
    if(sensitive(v.text)||v.kind==="formula"||id&&(v.kind!=="text"||exp.test(v.text.trim())))return "Quarantined";
    return id?v.text:v.text.replace(/\p{Zs}/gu," ").trim();
  };
  return {id:sku.text,tags:[...tags],risk:flags.length?1:0,cells:[String(r.line),clean(handle,true),clean(sku,true),clean(bar,true),pr.text&&!amount(pr)?"Quarantined":clean(pr),clean(at(r,pos.title)),flags.join(" · ")||"Clear"]};
 });
 return {cols:["Row","Handle","SKU","Barcode","Price","Cleaned title","Validation"],rows,tags:["Identity","Unsafe cell","Handle","Price","Whitespace"],limit:25,label:"Cleaned preview"};
}
const api={margin,merge,shopify};globalThis.SheetTools=api;if(typeof module==="object"&&module.exports)module.exports=api;
})();
