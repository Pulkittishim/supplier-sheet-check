/* Validate the extracted table locally. A PDF itself belongs in the consented managed workflow. */
(() => {
  "use strict";
  const headers = ["sku","product_name","wholesale_cost","pack_size","currency","source_page","confidence_flag"];
  function evaluate(mode, table) {
    const names = table.headers.map(s => s.trim().toLowerCase());
    const columns = Object.fromEntries(headers.map(name => {
      if (names.filter(s => s === name).length !== 1) throw Error("Include exactly one " + name + " column.");
      return [name,names.indexOf(name)];
    }));
    const records = table.rows.map(row => {
      const cells = Object.fromEntries(headers.map(key => [key,row.cells[columns[key]] || {text:"",kind:"text"}]));
      return {line:row.line,cells,values:Object.fromEntries(headers.map(key => [key,cells[key].text]))};
    });
    const counts = new Map();
    const numericSpellings = new Map();
    for (const {values:v} of records) {
      counts.set(v.sku, (counts.get(v.sku) || 0) + 1);
      if (/^\d+$/.test(v.sku)) {
        const key = v.sku.replace(/^0+(?=\d)/,"");
        if (!numericSpellings.has(key)) numericSpellings.set(key,new Set());
        numericSpellings.get(key).add(v.sku);
      }
    }
    let cleared = 0;
    const detail = [];
    for (const {line,cells,values:v} of records) {
      const reasons = [];
      if (!/^[1-9]\d{0,5}$/.test(v.source_page)) reasons.push("missing or invalid source page");
      if (v.confidence_flag !== "ok") reasons.push("source needs confirmation");
      if (Object.values(cells).some(c => c.kind === "formula" || /^[=+@\t\r]/.test(c.text))) reasons.push("formula-like cell");
      if (cells.sku.kind !== "text" || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,95}$/.test(v.sku) || /^\d+(?:\.\d*)?e[+-]?\d+$/i.test(v.sku)) reasons.push("confirm the exact text SKU");
      if (v.sku && counts.get(v.sku)>1) reasons.push("repeated SKU");
      if (numericSpellings.get(v.sku.replace(/^0+(?=\d)/,""))?.size>1) reasons.push("possible leading-zero collision");
      if (!v.product_name.trim()) reasons.push("missing product name");
      const cost = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(v.wholesale_cost);
      if (!cost || !/[1-9]/.test(v.wholesale_cost)) reasons.push("confirm case cost");
      if (!/^[1-9]\d{0,5}$/.test(v.pack_size)) reasons.push("confirm positive case quantity");
      if (v.currency !== "USD") reasons.push("requires comparable USD pricing");
      const location = "Row "+line+(/^[1-9]\d{0,5}$/.test(v.source_page) ? " · PDF p. "+v.source_page : "");
      if (reasons.length) {
        detail.push(location+" · Manual Review — "+reasons.join(", ")+".");
      } else {
        const frac=cost[2] || "", cents=BigInt(cost[1]+frac)*100n, den=10n**BigInt(frac.length)*BigInt(v.pack_size);
        const rounded=(cents*2n+den)/(2n*den);
        ++cleared;
        detail.push(location+" · "+v.sku+" · $"+(rounded/100n)+"."+(rounded%100n).toString().padStart(2,"0")+" per unit (rounded).");
      }
    }
    return [cleared+" ready for comparison · "+(records.length-cleared)+" in Manual Review",...detail];
  }
  globalThis.PDFReview = {evaluate};
  if (typeof module==="object" && module.exports) module.exports={evaluate};
})();
