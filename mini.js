/* Catalog examples. All identifiers stay strings; prices use exact BigInt fractions. */
(() => {
  "use strict";
  function decimal(raw, label) {
    const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(raw).trim());
    if (!match) throw Error("Enter " + label + " as a nonnegative decimal with up to six decimal places.");
    const digits = match[2] || "";
    return [BigInt(match[1] + digits), 10n ** BigInt(digits.length)];
  }
  function quantity(raw) {
    if (!/^[1-9]\d{0,8}$/.test(String(raw).trim())) throw Error("Enter a positive whole number for each pack quantity.");
    return BigInt(String(raw).trim());
  }
  function divide(a, b) {
    if (b[0] === 0n) throw Error("The comparison needs a nonzero denominator.");
    return [a[0]*b[1], a[1]*b[0]];
  }
  const diff = (a,b) => [a[0]*b[1]-b[0]*a[1],a[1]*b[1]];
  const scale = (a,n) => [a[0]*n,a[1]];
  const perUnit = (cost,qty) => divide(decimal(cost,"the pack cost"),[quantity(qty),1n]);
  function fixed(a, places) {
    const den=a[1], negative=a[0]<0n, num=(negative ? -a[0] : a[0])*10n**BigInt(places);
    const rounded=(2n*num+den)/(2n*den);
    const repr=rounded.toString().padStart(places+1,"0");
    return (negative && rounded ? "−" : "") + (places ? repr.slice(0,-places)+"."+repr.slice(-places) : repr);
  }
  const dollars = (a, places=2) => "$"+fixed(a,places);
  const percent = a => fixed(scale(a,100n),2)+"%";
  function retail(raw) {
    const value=decimal(raw,"retail");
    if (!value[0]) throw Error("Enter a retail price greater than zero.");
    return value;
  }
  function barcode(v) {
    const s=v.value;
    if (!s) throw Error("Enter the barcode exactly as it appears in the source.");
    if (/^\s*[+-]?(?:\d+\.?\d*|\.\d+)[eE][+-]?\d+\s*$/.test(s))
      return ["Scientific notation detected","Obtain the original identifier as text. An exponent alone cannot establish which digits or leading zeroes were present."];
    if (/\s/u.test(s) || /[\u200b-\u200d\ufeff]/u.test(s)) return ["Whitespace found","Compare each character with the original package code before changing the field."];
    if (!/^\d+$/.test(s)) return ["Contains non-digit characters","Confirm whether this field is a vendor SKU or a numeric GTIN."];
    if (![8,12,13,14].includes(s.length)) return ["Review the identifier length",s.length+" digits supplied. A GTIN uses 8, 12, 13 or 14 digits. Keep the source field as text."];
    let sum=0;
    for (let i=s.length-2,j=0; i>=0; i--,j++) sum+=Number(s[i])*(j%2 ? 1 : 3);
    const expected=(10-sum%10)%10;
    return Number(s.at(-1))===expected ? ["Check digit matches",s.length+" digits retained. A matching check digit alone does not verify ownership or product identity."] : ["Check digit mismatch","For the supplied prefix the calculated check digit is "+expected+". Confirm the entire original code before making a correction."];
  }
  function identity(v) {
    if (!v.left || !v.right) throw Error("Enter both identifiers exactly as supplied.");
    if (v.left === v.right) return ["Exact text match","Both identifiers have identical characters. Confirm product attributes before applying a cost update."];
    if (/^\d+$/.test(v.left) && /^\d+$/.test(v.right) && v.left.replace(/^0+(?=\d)/,"") === v.right.replace(/^0+(?=\d)/,""))
      return ["Leading-zero collision","The identifiers become equal only after removing leading zeros. Keep both original values and resolve the mapping with a trusted product record."];
    const comparable = s => s.replace(/[\s\u200b-\u200d\ufeff]/gu,"").normalize("NFKC").toLowerCase();
    if (comparable(v.left)===comparable(v.right)) return ["Visually similar identifiers","The strings differ by spacing, Unicode form or case. Review both source records before matching."];
    return ["Different identifiers","Keep these records separate unless a documented cross-reference links them."];
  }
  function variants(v) {
    if (Object.values(v).some(s=>!s.trim())) throw Error("Fill in both product handles, variant SKUs and option values.");
    const sameHandle=v.handle1===v.handle2, sameOption=v.option1===v.option2;
    if (v.sku1===v.sku2) return ["Repeated variant SKU","Check whether both source rows describe the same inventory item. Reconcile the SKU and option combination before updating."];
    if (sameHandle && sameOption) return ["Repeated handle and option","Two SKUs target the same product and option selection. Compare the exported variant rows before importing."];
    return sameHandle ? ["Distinct options under one handle","The two example rows describe different options and SKUs. Keep the shared product grouping when the source agrees."] : ["Different product groups","The handles indicate separate products. Confirm whether the source intended a variant or a separate listing."];
  }
  function barcodeSource(v) {
    const source = v.source, seen = v.seen;
    if (!/^\d{1,32}$/.test(source)) throw Error("Paste the independently confirmed barcode as digits, keeping every leading zero.");
    if (seen === source) return ["Exact source-text match", "All " + source.length + " characters match the confirmed barcode."];
    if (/^\d+$/.test(seen)) return ["Barcode strings differ", "Preserve both values and check the product record before importing."];
    const m = /^(\d{1,18})(?:\.(\d{1,18}))?[Ee]([+-]?\d{1,2})$/.exec(seen);
    if (!m) throw Error("Enter the raw digits or an unsigned scientific-notation value such as 1.23E+11.");
    const fraction = m[2] || "", coefficient = BigInt(m[1] + fraction);
    const shift = Number(m[3]) - fraction.length, raw = BigInt(source);
    const scale10 = 10n ** BigInt(Math.abs(shift));
    // Test the displayed precision using decimal round-half-up. Never expand a displayed code into an item ID.
    const rounded = shift >= 0 ? (2n*raw+scale10)/(2n*scale10) : raw*scale10;
    if (rounded !== coefficient) return ["Source disagrees at the displayed precision", "Even rounding the confirmed numeric digits to the entered precision does not give " + seen + ". Hold this import row."];
    return ["Consistent with rounding; identity remains unconfirmed", "The source value rounds to the displayed number. Other barcodes can give the same display. Use the independently verified source text when preparing the import."];
  }
  function optionRows(v) {
    if (!v.handle1 || !v.handle2) throw Error("Enter the product handle for both variant rows.");
    const read = r => [1,2,3].map(i=>String(v["option"+r+i] || ""));
    const a=read(1), b=read(2);
    if ([v.handle1,v.handle2,...a,...b].some(s=>s !== s.trim()))
      return ["Whitespace needs review", "At least one field has surrounding whitespace. Inspect the original row before deciding whether the options match."];
    if (!a[0] || !b[0] || (a[2]&&!a[1]) || (b[2]&&!b[1]) || a.some((s,i)=>Boolean(s)!==Boolean(b[i]))) {
      return ["Check the option columns first", "Both variant rows need the same populated option positions, starting with Option1. Align the option names and exclude image-only rows."];
    }
    if (v.handle1!==v.handle2) return ["Different product handles", "The rows belong to different exact-text handle groups. A matching color or size across those groups does not create a duplicate tuple."];
    const differences=a.map((s,i)=>s!==b[i]?"Option"+(i+1):"").filter(Boolean);
    if (differences.length) return ["Distinct option tuples under one handle", differences.join(", ")+" differs. Preserve the shared handle if these are variants of the same product."];
    return ["Repeated handle and complete option tuple", "Both rows target the same selection under "+v.handle1+". Reconcile variant identity against a fresh product export before merging rows."];
  }
  function upcRecovery(v) {
    if (!/^\d{12}$/.test(v.source)) throw Error("Enter a trusted GTIN-12 containing exactly 12 ASCII digits.");
    let weighted=0;
    for (let i=0;i<11;i++) weighted+=(v.source.charCodeAt(i)-48)*(i%2?1:3);
    const check=(10-weighted%10)%10;
    if (Number(v.source.at(-1))!==check)
      return ["Source check digit fails", "The supplied first 11 digits give check digit "+check+". Obtain a clean item record before comparing the spreadsheet value."];
    if (!/^\d{1,12}$/.test(v.seen)) throw Error("Paste the Excel value as 1 to 12 digits. For an exponent string use the scientific-notation checker.");
    if (v.seen===v.source) return ["All 12 digits match the checked source", "The final digit passes the GTIN-12 checksum. Verify that this source belongs to the same selling unit."];
    const missing=12-v.seen.length;
    if (missing && v.source==="0".repeat(missing)+v.seen)
      return ["Only leading zeros differ", "The Excel value lacks "+missing+" leading zero"+(missing===1?"":"s")+" from the supplied source. Confirm the physical item, then copy the full 12-character source value as text."];
    return ["Difference beyond leading zeros", "Left-padding cannot reconcile these values. Inspect the source record, the selling unit and the original workbook."];
  }
  function groceryRepack(v) {
    const prev=perUnit(v.cost1,v.qty1), now=perUnit(v.cost2,v.qty2);
    const movement=diff(now,prev), price=retail(v.retail);
    return ["Unit cost "+dollars(prev,4)+" → "+dollars(now,4),
      "Case total change "+dollars(diff(decimal(v.cost2,"second case cost"),decimal(v.cost1,"first case cost")))+". Per sellable unit the change is "+dollars(movement,4)+".",
      prev[0] ? "Unit cost change "+percent(divide(movement,prev))+"." : "A percentage change needs a positive baseline unit cost.",
      "Gross margin at fixed retail "+percent(divide(diff(price,prev),price))+" → "+percent(divide(diff(price,now),price))+"."];
  }
  function bottleMargin(v) {
    const a=perUnit(v.cost1,v.qty1), b=perUnit(v.cost2,v.qty2), ml1=quantity(v.ml1), ml2=quantity(v.ml2);
    if (ml1!==ml2) return ["Different bottle sizes; margin comparison withheld",
      ml1+" mL versus "+ml2+" mL. Compare each with the retail price for its own bottle size.",
      "Wholesale reference per liter: "+dollars(divide(scale(a,1000n),[ml1,1n]),4)+" and "+dollars(divide(scale(b,1000n),[ml2,1n]),4)+"."];
    const p=retail(v.retail), gm1=divide(diff(p,a),p), gm2=divide(diff(p,b),p);
    return ["Bottle margin "+percent(gm1)+" → "+percent(gm2),
      "Wholesale per "+ml1+" mL bottle: "+dollars(a,4)+" and "+dollars(b,4)+".",
      "At "+dollars(p)+" retail the margin difference is "+fixed(scale(diff(gm2,gm1),100n),2)+" percentage points."];
  }
  function evaluate(type,v) {
    if (type==="shop-barcode-source") return barcodeSource(v);
    if (type==="handle-options") return optionRows(v);
    if (type==="excel-gtin12") return upcRecovery(v);
    if (type==="grocery-repack") return groceryRepack(v);
    if (type==="bottle-margin") return bottleMargin(v);
    if (type==="barcode") return barcode(v);
    if (type==="identity") return identity(v);
    if (type==="variants") return variants(v);
    if (type==="formula") {
      if (v.value==="") throw Error("Enter one decoded CSV cell.");
      return /^[\t\r\n]/.test(v.value)||/^[\s\uFEFF]*[=+\-@]/u.test(v.value) ?
        ["Review spreadsheet interpretation","The first significant character or leading control character needs review. Preserve the source literal and import the column as text."] :
        ["No leading formula indicator found","This check examines a single decoded cell for leading indicators. Inspect the complete file with the validator."];
    }
    if (type==="pack" || type==="erosion" || type==="quotes") {
      const a=perUnit(v.cost1,v.qty1);
      if (type==="pack") return [dollars(a,4)+" per selling unit","Pack cost "+dollars(decimal(v.cost1,"cost"))+" divided by "+quantity(v.qty1)+" selling units. Use the unrounded result for comparisons."];
      const b=perUnit(v.cost2,v.qty2), movement=diff(b,a);
      const detail="First unit cost "+dollars(a,4)+" · Second unit cost "+dollars(b,4);
      if (type==="quotes") return [movement[0] === 0n ? "Equal unit costs" : (movement[0] > 0n ? "First" : "Second")+" quote has the lower unit cost", detail,"Difference per unit "+dollars([movement[0]<0n ? -movement[0] : movement[0],movement[1]],4)+". Shipping, terms and minimum order quantities are separate."];
      const sell=retail(v.retail), gm1=divide(diff(sell,a),sell), gm2=divide(diff(sell,b),sell);
      return ["Current gross margin "+percent(gm2),detail,"At fixed retail, margin moves from "+percent(gm1)+" to "+percent(gm2)+", a change of "+fixed(scale(diff(gm2,gm1),100n),2)+" percentage points."];
    }
    if (type==="margin" || type==="policy") {
      const c=decimal(v.cost,"unit cost"), price=retail(v.retail);
      const gm=divide(diff(price,c),price);
      if (type==="margin") return ["Gross margin "+percent(gm),"Gross profit "+dollars(diff(price,c))+" per selling unit.",c[0] ? "Markup on cost "+percent(divide(diff(price,c),c))+"." : "Markup is undefined at zero cost."];
      const map=retail(v.map),msrp=retail(v.msrp),delta=diff(price,map);
      return [delta[0]<0n ? "Proposed price falls below entered MAP" : "Proposed price meets or exceeds entered MAP","Proposed gross margin "+percent(gm)+".","Margin at MAP "+percent(divide(diff(map,c),map))+" · Margin at MSRP "+percent(divide(diff(msrp,c),msrp))+"."];
    }
    throw Error("Unknown calculator.");
  }
  function element(tag,text) {
    const node=document.createElement(tag);
    if(text!==undefined) node.textContent=text;
    return node;
  }
  function mount() {
    const root=document.querySelector("#mini-app");
    if (!root) return;
    const preset=JSON.parse(document.querySelector("#mini-preset").textContent);
    const form=element("form"), fields=element("div"), result=element("output");
    form.className="mini-form";fields.className="mini-fields";result.className="mini-result";result.setAttribute("aria-live","polite");
    for (const f of preset.fields) {
      const label=element("label"),input=element(root.dataset.mini==="formula" ? "textarea" : "input");
      label.append(element("span",f.label),input);
      input.name=f.key;input.value=f.value;input.maxLength=255;input.autocomplete="off";
      if (/^(qty|cost|retail|msrp|map)/.test(f.key)) input.inputMode="decimal";
      fields.append(label);
    }
    const button=element("button",["barcode","identity","variants","formula","shop-barcode-source","handle-options","excel-gtin12"].includes(root.dataset.mini) ? "Check values" : "Calculate");
    button.type="submit";form.append(fields,button,result);root.replaceChildren(form);
    function render() {
      try {
        const lines=evaluate(root.dataset.mini,Object.fromEntries(new FormData(form)));
        result.replaceChildren(...lines.map((line,i)=>element(i===0?"strong":"span",line)));
      } catch(err) {result.replaceChildren(element("span",err.message));}
    }
    form.addEventListener("submit",event=>{event.preventDefault();render();});render();
  }
  if(typeof module!=="undefined" && module.exports) module.exports={evaluate};
  if(typeof document!=="undefined") mount();
})();
