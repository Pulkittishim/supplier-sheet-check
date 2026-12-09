"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {csv}=require("./dist/assets/tool-reader.js");
const {evaluate}=require("./dist/assets/pos.js");
const guides=require("./pos-guides.json");
const run=(mode,body)=>evaluate("pos-"+mode,csv(body)).join("\n");
const sample=mode=>guides.find(g=>g.mini==="pos-"+mode).preset.csv;

test("all eight editable presets have unique paths, metadata and FAQs and highlight a real finding",()=>{
  for(const pick of [g=>g.path,g=>g.title,g=>g.summary,g=>g.faq[0].q]) assert.equal(new Set(guides.map(pick)).size,8);
  for(const g of guides){
    const lines=evaluate(g.mini,csv(g.preset.csv));
    assert.match(lines[0],/[1-9]\d* to review$/);
    assert.equal(g.preset.csv.split("\n").length,lines.length);
    assert.ok(g.sources.length && g.related.length && g.faq.length>=2);
  }
});
test("Lightspeed separates R default and vendor cost from X supply price",()=>{
  assert.match(run("lightspeed",sample("lightspeed")),/Vendor Cost needs both/);
  assert.match(run("lightspeed",sample("lightspeed").replace(",Trail Supply,,",",Trail Supply,OR-18,")),/0 to review/);
  assert.match(run("lightspeed","sku,supply_price\n0012,0.125"),/0012 — X-Series supply price 0.125/);
  assert.match(run("lightspeed","System ID,Default Cost\n002,1.234"),/2 decimal places/);
  assert.throws(()=>run("lightspeed","sku,supply_price,Default Cost\nx,12,12"),/Separate/);
});
test("Shopify margins use the active price, retaining legacy CSV fields",()=>{
  assert.match(run("shopify",sample("shopify")),/37.50%/);
  const cleaned=sample("shopify").replace(",28.00,25.00,",",28.00,30.00,");
  assert.match(run("shopify",cleaned),/0 to review/);
  assert.match(run("shopify","Variant SKU,Variant Price,Variant Compare At Price,Cost per item\n0001,0,25,10"),/undefined/);
  assert.match(run("shopify","SKU,Price,Cost per item\n1,3,1"),/66.67%/);
  assert.throws(()=>run("shopify","SKU,Variant SKU,Price,Cost per item\na,a,3,1"),/Ambiguous/);
});
test("WooCommerce checks explicit options, ownership, SKU and child price",()=>{
  assert.match(run("woo",sample("woo")),/Medium is absent/);
  assert.match(run("woo",sample("woo").replace("34.00,Size,Medium","34.00,Size,Large")),/0 to review/);
  assert.match(run("woo",sample("woo").replace("APRON-M,APRON","APRON-M,BIB")),/verifiable variable parent/);
  assert.match(run("woo",sample("woo").replace("34.00,Size,Medium",",Size,Small")),/Repeated variation option/);
  assert.match(run("woo",sample("woo").replace("34.00,Size,Medium",",Size,Small")),/Regular price/);
  assert.match(run("woo","ID,Type,SKU,Parent,Regular price,Attribute 1 name,Attribute 1 value(s)\n107,variable,X,,,Size,S\n,variation,X-S,id:107,12,Size,S"),/0 to review/);
});
test("BigCommerce identity includes variant, currency and price-list scope",()=>{
  assert.match(run("bigcommerce",sample("bigcommerce")),/2 to review/);
  assert.match(run("bigcommerce",sample("bigcommerce").replace("481,USD,30","482,USD,30")),/0 to review/);
  assert.match(run("bigcommerce","Variant ID,Currency,Price\n481,usd,12"),/currency code/);
  assert.match(run("bigcommerce","Variant ID,Currency,Price,Price List ID\n481,USD,12,90\n481,USD,15,95"),/0 to review/);
  assert.throws(()=>run("bigcommerce","Product ID,Currency,Price\n51,USD,22"),/Missing column/);
});
test("Square checks variation tokens, per-location overwrite and item-level descriptions",()=>{
  assert.match(run("square",sample("square")),/replaces on-hand inventory with 0/);
  assert.match(run("square",sample("square").replace("12.00,0","12.00,")),/0 to review/);
  assert.match(run("square",sample("square").replace("EXAMPLE-SM","EXAMPLE-LG")),/token identifies multiple/);
  assert.match(run("square",sample("square").replace("Small,Loose leaf tea","Small,Tea bag")),/descriptions differ/);
  assert.throws(()=>run("square","Item Name,Variation Name,Description,SKU\nA,Small,Small pot,01"),/Token/);
});
test("Clover fixed, per unit and variable price types use different rules",()=>{
  assert.match(run("clover",sample("clover")),/Per-unit price needs a unit/);
  assert.match(run("clover",sample("clover").replace("2.25,\n","2.25,m\n")),/0 to review/);
  assert.match(run("clover","Name,Price Type,Price\nLabor,VARIABLE,40"),/preset amount/);
  const t=csv("Name,SKU,Price Type,Price\nTest,00123,Fixed,0");
  t.rows[0].cells[1].kind="numeric";
  assert.match(evaluate("pos-clover",t).join(" "),/original identifier/);
});
test("Accounting crosswalk computes exact deltas only for unique comparable purchases",()=>{
  assert.match(run("accounting",sample("accounting")),/\+0.125 USD per each/);
  assert.match(run("accounting",sample("accounting").replace(",foot,coil,",",foot,foot,")),/0 to review/);
  assert.match(run("accounting",sample("accounting").replace("PIPE-02,829","PIPE-02,804")),/Repeated NetSuite/);
  const blocked=run("accounting",sample("accounting").split("\n").slice(0,2).join("\n").replace(",USD,USD",",USD,CAD"));
  assert.match(blocked,/currencies differ/);assert.doesNotMatch(blocked,/NetSuite minus/);
});
test("Ascend never divides case MSRP until its basis is confirmed",()=>{
  const result=run("ascend",sample("ascend"));
  assert.match(result,/8.0000 per item/);assert.match(result,/Confirm MSRP basis/);
  assert.match(run("ascend",sample("ascend").replace("4,16.00,\n","4,16.00,each\n")),/0 to review/);
  assert.match(run("ascend",sample("ascend").replace("12,96.00","0,96.00")),/positive whole/);
  assert.match(run("ascend",sample("ascend").replace("001234560118","001234560117")),/UPC is shared/);
});
test("formulas, conflicting mapped headers and typed spreadsheet identities fail closed",()=>{
  assert.match(run("shopify","SKU,Price,Cost per item,Note\n001,10,3,=A2"),/Formula-like/);
  assert.throws(()=>run("ascend","Part Number,CaseQty,Case Qty,MSRP\na,1,1,10"),/Ambiguous/);
  const t=csv("SKU,Price,Cost per item\n001,10,3");
  t.rows[0].cells[0].kind="numeric";
  const result=evaluate("pos-shopify",t).join(" ");assert.match(result,/original identifier/);assert.doesNotMatch(result,/gross margin/);
});
