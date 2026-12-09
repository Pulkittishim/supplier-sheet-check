/* Read-only preflight checks for supplier and item spreadsheets. */
(function () {
  "use strict";
  const normalize = value => String(value).trim().toLowerCase().replace(/[ _-]+/g, " ");
  const currencyPattern = /^[A-Z]{3}$/;
  const pair = (...parts) => JSON.stringify(parts);
  const display = value => value.length > 75 ? value.slice(0, 72) + "…" : value;

  function sheetContext(table) {
    const columns = new Map();
    table.headers.forEach((name, index) => {
      const label = normalize(name);
      if (!label) return;
      if (columns.has(label)) throw Error("Duplicate column “" + display(name) + "”. Keep one copy before checking.");
      columns.set(label, index);
    });
    function column(names, required = true) {
      const hits = [...new Set(names.map(normalize).filter(name => columns.has(name)).map(name => columns.get(name)))];
      if (hits.length > 1) throw Error("Ambiguous columns for " + names[0] + ". Choose one source column.");
      if (!hits.length && required) throw Error("Missing column “" + names[0] + "”. See the example headers.");
      return hits[0] ?? -1;
    }
    const rows = table.rows.map(record => {
      const formula = record.cells.some(c => c && (c.kind === "formula" || /^\s*[=+@]/.test(c.text) || /^\s*-[^\d.]/.test(c.text)));
      return {line:record.line, cells:record.cells, issues:formula ? ["Formula-like cell. Inspect the original values."] : [], notes:[]};
    });
    return {column, rows, columns};
  }
  const val = (r, i) => r.cells[i]?.text ?? "";
  function identifier(r, i, label, {optional = false, numeric = false} = {}) {
    const id = val(r, i);
    if (optional && id === "") return "";
    if (!id || id.length > 160 || id !== id.trim() || /[\x00-\x1f]/.test(id) ||
        /^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(id) ||
        (r.cells[i]?.kind !== "text" && !(numeric && r.cells[i]?.kind === "numeric" && /^[1-9]\d{0,14}$/.test(id)))) {
      r.issues.push(label + " needs its complete original identifier."); return "";
    }
    return id;
  }
  function matchGroups(rows, key, apply) {
    const groups = new Map();
    for (const row of rows) {
      const k = key(row);
      if (k === "") continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(row);
    }
    for (const group of groups.values()) if (group.length > 1) apply(group);
  }
  function repeats(rows, key, message) {
    matchGroups(rows, key, group => group.forEach(r => r.issues.push(message)));
  }
  // Six decimal places cover sub-cent unit costs. All arithmetic stays integral.
  function number(row, index, label, {optional = false, places = 6} = {}) {
    const text = val(row, index);
    if (optional && text === "") return null;
    const m = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(text);
    if (!m || (m[2]?.length || 0) > places) {
      row.issues.push("Check " + label + " (plain nonnegative decimal, up to " + places + " decimal places).");
      return null;
    }
    return BigInt(m[1]) * 1000000n + BigInt((m[2] || "").padEnd(6, "0"));
  }
  function fixed(numerator, denominator, places = 2) {
    const scale = 10n ** BigInt(places), abs = numerator < 0n ? -numerator : numerator;
    const rounded = (abs * scale * 2n + denominator) / (2n * denominator);
    const s = rounded.toString().padStart(places + 1, "0");
    return (numerator < 0n && rounded ? "−" : "") + s.slice(0, -places) + "." + s.slice(-places);
  }
  function unitAmount(value) {
    return fixed(value, 1000000n, 6).replace(/(\.\d{2})0{4}$/, "$1").replace(/(\.\d{2,}?[1-9])0+$/, "$1");
  }
  function positiveInteger(r, index, label) {
    const s = val(r, index);
    if (/^[1-9]\d{0,6}$/.test(s)) return BigInt(s);
    r.issues.push(label + " must be a positive whole number."); return null;
  }
  function lightspeed({rows, column}) {
    const x = column(["supply_price"], false), def = column(["Default Cost"], false), ven = column(["Vendor Cost"], false);
    if (x >= 0 && (def >= 0 || ven >= 0)) throw Error("Separate the X-Series and R-Series templates.");
    if (x < 0 && def < 0 && ven < 0) throw Error("Missing cost column. Use supply_price, Default Cost or Vendor Cost.");
    const key = column(x >= 0 ? ["sku"] : ["System ID"]);
    const vendor = ven >= 0 ? column(["Vendor"]) : -1, vendorId = ven >= 0 ? column(["Vendor ID"]) : -1;
    for (const r of rows) {
      r.id = identifier(r, key, x >= 0 ? "SKU" : "System ID");
      if (x >= 0) {
        const cost = number(r, x, "supply_price");
        if (cost !== null) r.notes.push("X-Series supply price " + unitAmount(cost) + " per item.");
      } else {
        if (def >= 0) {
          const cost = number(r, def, "Default Cost", {places:2});
          if (cost !== null) r.notes.push("R-Series default cost " + unitAmount(cost) + ".");
        }
        if (ven >= 0 && val(r, ven) !== "") {
          number(r, ven, "Vendor Cost", {places:2});
          if (!val(r, vendor).trim() || !identifier(r, vendorId, "Vendor ID")) r.issues.push("Vendor Cost needs both a Vendor and Vendor ID.");
          else r.notes.push("Vendor cost mapped to " + display(val(r, vendor)) + ".");
        } else if (def < 0) r.issues.push("Vendor Cost is blank for this cost update.");
      }
    }
    repeats(rows, r => r.id, "Repeated item identifier in this update.");
  }
  function shopify({rows, column}) {
    const sku = column(["SKU","Variant SKU"]), cost = column(["Cost per item"]);
    const selling = column(["Price","Variant Price"]), compare = column(["Compare-at price","Variant Compare At Price"],false);
    for (const r of rows) {
      r.id = identifier(r, sku, "Variant SKU");
      const c = number(r, cost, "Cost per item"), s = number(r, selling, "Price"), ref = number(r, compare, "Compare-at price", {optional:true});
      if (s === 0n) r.issues.push("Zero selling price makes gross margin undefined.");
      if (c !== null && s > 0n) r.notes.push("Selling-price gross margin " + fixed((s-c)*100n, s) + "%.");
      if (ref !== null && s !== null && ref <= s) r.issues.push("Compare-at price is at or below the selling price. Review the sale display.");
      if (c !== null && s !== null && c > s) r.issues.push("Selling price is below cost.");
    }
    repeats(rows, r => r.id, "Repeated variant SKU. Verify the individual variant.");
  }
  function woo({rows,column,columns}) {
    const type = column(["Type"]), sku = column(["SKU"]), parent = column(["Parent"]), price = column(["Regular price"]);
    const sale = column(["Sale price"],false), id = column(["ID"],false);
    const attributes = [];
    for (const header of columns.keys()) {
      const m = /^attribute (\d+) (?:name|value\(s\))$/.exec(header);
      if (m && !attributes.some(a => a.n === m[1])) attributes.push({n:m[1],name:column(["Attribute "+m[1]+" name"]),value:column(["Attribute "+m[1]+" value(s)"])});
    }
    const family = new Map();
    for (const r of rows) {
      r.type = val(r,type).split(",").map(x=>x.trim()).filter(x=>["variable","variation"].includes(x));
      r.id = identifier(r,sku,"SKU");
      if (r.type.length !== 1) { r.issues.push("Expected a variable parent or variation row."); continue; }
      r.type = r.type[0];
      if (r.type === "variable") {
        const ref = id >= 0 ? identifier(r,id,"ID",{optional:true,numeric:true}) : "";
        for (const k of [r.id, ref && "id:"+ref].filter(Boolean)) {
          if (family.has(k)) { const previous=family.get(k); if(previous) previous.issues.push("Parent reference is ambiguous."); r.issues.push("Parent reference is ambiguous.");family.set(k,null); }
          else family.set(k,r);
        }
        r.notes.push("Variable parent record.");
      }
    }
    repeats(rows,r=>r.id,"Repeated SKU across parent or variation rows.");
    for (const r of rows.filter(r=>r.type==="variation")) {
      const key=identifier(r,parent,"Parent"), match=family.get(key);
      if (!match || match.issues.length) r.issues.push("Supply a unique, verifiable variable parent in this sheet.");
      const p=number(r,price,"variation Regular price"), sp=number(r,sale,"variation Sale price",{optional:true});
      if (sp !== null && p !== null && sp >= p) r.issues.push("Review Sale price against Regular price.");
      const selected=[], parentOptions=new Map();
      if (match) for (const a of attributes) {
        const name=val(match,a.name);
        if(name) parentOptions.set(name,val(match,a.value).split(",").map(s=>s.trim()));
      }
      for (const a of attributes) {
        const name=val(r,a.name), option=val(r,a.value);
        if (!name && !option) continue;
        if (!name || !option) {r.issues.push("Attribute "+a.n+" is incomplete or uses an any-value option."); continue;}
        if (match && !parentOptions.get(name)?.includes(option)) r.issues.push("Option "+display(name+" = "+option)+" is absent from this parent.");
        selected.push([name,option]);
      }
      if (match && parentOptions.size && new Set(selected.map(a=>a[0])).size !== parentOptions.size) r.issues.push("Variation does not specify each parent attribute.");
      if (!selected.length) r.issues.push("Supply attribute columns and a specific option for this variation.");
      if (key && selected.length) r.optionKey=pair(key,selected.sort((a,b)=>a[0].localeCompare(b[0])));
      r.notes.push("Variation of "+display(key)+"; regular price "+(p===null?"unresolved":unitAmount(p))+".");
    }
    repeats(rows,r=>r.optionKey || "","Repeated variation option combination for the same parent.");
  }
  function bigcommerce({rows,column}) {
    const variant=column(["Variant ID"]), currency=column(["Currency"]), price=column(["Price"]), sale=column(["Sale price"],false);
    const list=column(["Price List ID"],false);
    for (const r of rows) {
      r.id=identifier(r,variant,"Variant ID",{numeric:true});
      if (r.id && !/^[1-9]\d*$/.test(r.id)) r.issues.push("Expected a positive BigCommerce variant ID.");
      const cur=val(r,currency), listId=list<0?"single list":identifier(r,list,"Price List ID",{numeric:true});
      if (!currencyPattern.test(cur)) r.issues.push("Supply an uppercase, three-letter currency code and verify it is enabled.");
      r.recordKey=r.id && listId && currencyPattern.test(cur) ? pair(listId,r.id,cur) : "";
      const base=number(r,price,"Price"), discount=number(r,sale,"Sale price",{optional:true});
      if(base===0n || discount===0n) r.issues.push("Zero price supplied. Confirm the intended override.");
      if(base!==null && discount!==null && discount>base) r.issues.push("Sale price exceeds the override price.");
      r.notes.push("Variant "+display(r.id)+" · "+display(cur)+" price-list override.");
    }
    repeats(rows,r=>r.recordKey,"Two rows target the same variant, currency and price list.");
  }
  function square({rows,column,columns}) {
    const item=column(["Item Name"]), variation=column(["Variation Name"]), desc=column(["Description"]);
    const sku=column(["SKU"]), token=column(["Token"]), price=column(["Price"],false);
    const quantities=[...columns].filter(([name])=>/^new quantity(?: |$)/.test(name));
    for (const r of rows) {
      r.id=identifier(r,sku,"SKU",{optional:true});r.token=identifier(r,token,"Token",{optional:true});
      r.item=val(r,item);r.variant=val(r,variation);r.desc=val(r,desc);
      if (!r.item.trim() || !r.variant.trim()) r.issues.push("Identify this item and its variation.");
      r.notes.push(r.token ? "Existing variation token present." : "Blank token. Confirm this variation is new or belongs to an account transfer.");
      if (price>=0 && (!val(r,price) || normalize(val(r,price))==="variable")) r.notes.push("Variable price at sale.");
      else if (price>=0) number(r,price,"Price");
      for (const [label,index] of quantities) if(val(r,index)!=="") r.issues.push(display(label)+" replaces on-hand inventory with "+display(val(r,index))+".");
    }
    repeats(rows,r=>r.token,"One Square token identifies multiple rows.");
    repeats(rows,r=>r.item && r.variant ? pair(r.item,r.variant) : "","Item and variation name repeat.");
    matchGroups(rows,r=>r.item,group=>{
      if(new Set(group.map(r=>r.desc)).size>1) group.forEach(r=>r.issues.push("Variation descriptions differ within the same item."));
    });
  }
  function clover({rows,column}) {
    const name=column(["Name","Item name"]), type=column(["Price Type"]), price=column(["Price"]);
    const unit=column(["Price Unit","Unit Name","Unit"],false), sku=column(["SKU"],false), code=column(["Product Code","Code"],false);
    for(const r of rows) {
      r.id=sku>=0 ? identifier(r,sku,"SKU",{optional:true}) : "";
      r.code=code>=0 ? identifier(r,code,"Product Code",{optional:true}):"";
      if (!val(r,name).trim()) r.issues.push("Missing item name.");
      const kind=normalize(val(r,type)).replace(/\s+/g," "), u=val(r,unit).trim();
      if (kind==="variable") {
        if(val(r,price)!=="" && number(r,price,"variable price")!==0n) r.issues.push("Variable mode has a preset amount. Confirm how the item should ring up.");
        r.notes.push("Cashier enters the price at sale.");
      } else if (kind==="fixed" || kind==="per unit") {
        const p=number(r,price,"Price");
        if(kind==="per unit" && !u) r.issues.push("Per-unit price needs a unit such as lb or metre.");
        if(kind==="fixed" && u) r.issues.push("Fixed-price item has a unit label. Check the intended price type.");
        if(p!==null) r.notes.push(kind==="fixed"?"Fixed item price "+unitAmount(p)+".":"Unit rate "+unitAmount(p)+" per "+display(u || "unconfirmed unit")+".");
      } else r.issues.push("Expected Fixed, Variable or Per Unit price type.");
    }
    repeats(rows,r=>r.id,"Repeated Clover SKU.");
    repeats(rows,r=>r.code,"Product Code is shared by multiple items. Confirm the scanner mapping.");
  }
  function accounting({rows,column}) {
    const item=column(["QuickBooks SKU"]), ns=column(["NetSuite Internal ID"]), old=column(["QuickBooks cost"]), current=column(["NetSuite purchase price"]);
    const uc=column(["QuickBooks unit"]), un=column(["NetSuite unit"]), cc=column(["QuickBooks currency"]), cn=column(["NetSuite currency"]);
    for(const r of rows) {
      r.id=identifier(r,item,"QuickBooks SKU");r.erp=identifier(r,ns,"NetSuite Internal ID",{numeric:true});
      if(r.erp && !/^[1-9]\d*$/.test(r.erp)) r.issues.push("Use the positive NetSuite internal item ID from the crosswalk.");
      const a=number(r,old,"QuickBooks cost"), b=number(r,current,"NetSuite purchase price");
      if(!val(r,uc).trim() || val(r,uc)!==val(r,un)) r.issues.push("Purchase units differ or are missing. Confirm the conversion before comparing.");
      if(!currencyPattern.test(val(r,cc)) || val(r,cc)!==val(r,cn)) r.issues.push("Source currencies differ or are missing.");
      if(!r.issues.length && a!==null && b!==null) {
        const delta=b-a;
        r.notes.push("NetSuite minus QuickBooks: "+(delta>0n?"+":"")+unitAmount(delta)+" "+val(r,cc)+" per "+display(val(r,uc))+".");
      }
    }
    repeats(rows,r=>r.id,"Repeated QuickBooks SKU. Resolve the crosswalk before comparing.");
    repeats(rows,r=>r.erp,"Repeated NetSuite Internal ID. Resolve the crosswalk before comparing.");
  }
  function ascend({rows,column}) {
    const part=column(["PartNo","Part Number","Vendor Part Number"]), qty=column(["CaseQty","Case Qty"]), msrp=column(["MSRP"]);
    const basis=column(["MSRP basis"],false), upc=column(["UPC"],false);
    for(const r of rows) {
      r.id=identifier(r,part,"Vendor part number");
      if(upc>=0) r.upc=identifier(r,upc,"UPC",{optional:true});
      const q=positiveInteger(r,qty,"CaseQty"), p=number(r,msrp,"MSRP"), b=normalize(val(r,basis));
      if(p===null || q===null) continue;
      if(b==="each" || (!b && q===1n)) r.notes.push("Per-item MSRP "+unitAmount(p)+" with "+q+" in the case.");
      else if(b==="case") r.notes.push("Confirmed full-case MSRP divided by "+q+" gives "+fixed(p,q*1000000n,4)+" per item. Check rounding before import.");
      else r.issues.push("Confirm MSRP basis as each or case before using a bulk price.");
    }
    repeats(rows,r=>r.id,"Vendor part number repeats in this supplier update.");
    repeats(rows,r=>r.upc||"","UPC is shared across vendor rows. Check which in-store product should receive the update.");
  }
  const checks={"pos-lightspeed":lightspeed,"pos-shopify":shopify,"pos-woo":woo,"pos-bigcommerce":bigcommerce,"pos-square":square,"pos-clover":clover,"pos-accounting":accounting,"pos-ascend":ascend};
  function evaluate(mode, table) {
    const run=Object.hasOwn(checks,mode) && checks[mode];
    if(!run) throw Error("Unknown POS check.");
    const ctx=sheetContext(table);
    run(ctx);
    const flagged=ctx.rows.filter(r=>r.issues.length), clean=ctx.rows.filter(r=>!r.issues.length);
    const lines=[ctx.rows.length+" rows checked · "+flagged.length+" to review"];
    for(const r of [...flagged,...clean].slice(0,40)) {
      const prefix="Row "+r.line+(r.id?" · "+display(r.id):"")+" — ";
      lines.push(prefix+(r.issues.length?r.issues:r.notes).join(" "));
    }
    if(ctx.rows.length>40) lines.push("Showing the first 40 results, with review rows first. Check smaller groups for full detail.");
    return lines;
  }
  const api={evaluate};
  globalThis.POSChecks=api;
  if(typeof module==="object" && module.exports) module.exports=api;
})();
