"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {csv}=require("./dist/assets/tool-reader.js");
const {margin,shopify,merge}=require("./dist/assets/tool-engine.js");
test("RFC records preserve text SKUs, physical rows and quoted titles",()=>{
 const t=csv('\ufeffsku,title\r\n00123,"Long\r\nname"\r\n00124,"ab,cd"');
 assert.deepEqual(t.rows.map(r=>[r.line,r.cells[0].text]),[[2,"00123"],[4,"00124"]]);
 assert.throws(()=>csv('sku\n"unfinished'));assert.throws(()=>csv("sku\nx,unexpected"));
});
test("pack changes normalize comparable each costs and target ending rounds up",()=>{
 const a=csv("sku,case_cost,pack_size\n0021,10.00,3"),b=csv("sku,case_cost,pack_size\n0021,10.10,2"),s=csv("Variant SKU,Variant Price\n0021,10");
 const row=margin([a,b,s],{target:"35",ending:"95"}).rows[0];
 assert.equal(row.cells[2],"$3.3333");assert.equal(row.cells[3],"$5.0500");assert.equal(row.cells[5],"49.50%");assert.equal(row.cells[6],"$7.95");
 assert.match(row.cells[1],/17\.17 pp/);assert.deepEqual(row.tags,["Pack change","Cost increase"]);
 const current=margin([b,s],{target:"35",ending:"99"});assert.equal(current.rows[0].cells[5],"$7.99");
});
test("exact collisions, typed/duplicate IDs and foreign currency suppress unsafe comparisons",()=>{
 const a=csv("sku,unit_cost,currency\n0012,2,USD\nx,2,EUR\nz,2,USD\nz,3,USD\nx1,4,USD");
 a.rows.at(-1).cells[0].kind="numeric";
 const s=csv("sku,retail_price\n12,9\nx,9\nz,9\nx1,8");
 const r=margin([a,s]);assert.ok(r.rows.every(x=>x.cells[4]==="—"));assert.ok(r.rows.some(x=>x.cells[1].includes("Ambiguous SKU")));
 assert.ok(r.rows.some(x=>x.cells[1].includes("original digits unverified")));
});
test("generic costs require a selected unit basis; case cost requires an integer pack",()=>{
 const a=csv("sku,cost,pack\n001,20,0"),s=csv("sku,retail_price\n001,12");
 assert.match(margin([a,s]).rows[0].cells[1],/Choose the generic/);
 assert.match(margin([a,s],{bases:["case"]}).rows[0].cells[1],/valid pack/);
});
test("detects injection across all cells; legitimate Shopify variants and image rows share a handle",()=>{
 const t=csv('Handle,Title,Variant SKU,Variant Barcode,Variant Price,Option1 Value,Image Src\nkit,@SUM(1),0012,001234567890,10,A,\nkit,Item,12,1.2E+11,12,B,\nkit,,,,,,https://example.test/item.png\nother,"'+String.fromCharCode(9)+'wow",42,12345678901,xx,A,\nother,"'+String.fromCharCode(13)+'line",55,12345678901,13,A,');
 const r=shopify(t);assert.ok(r.rows[0].tags.includes("Unsafe cell"));assert.ok(!r.rows[0].tags.includes("Handle"));assert.match(r.rows[0].cells.at(-1),/leading-zero/);
 assert.equal(r.rows[1].cells[3],"Quarantined");assert.deepEqual(r.rows[2].tags,[]);assert.ok(r.rows[3].tags.includes("Price"));assert.ok(r.rows[3].tags.includes("Handle"));assert.ok(r.rows[4].tags.includes("Unsafe cell"));
});
test("compares multiple vendors including exact ties, missing quotes and title conflicts",()=>{
 const tables=[csv("sku,title,case_cost,pack_size\nA,Clamp,18.00,6\nB,Kit,10,1\nC,Coupler,9,1","East"),csv("sku,title,unit_cost\nA,Clamp,3.00\nB,Kit XL,7","West"),csv("sku,title,case_cost,pack_size\nA,Clamp,13.00,4","South")];
 const r=merge(tables);assert.deepEqual(r.rows.find(x=>x.id==="A").best,[1,2]);assert.equal(r.rows.find(x=>x.id==="B").cells[4],"—");assert.equal(r.rows.find(x=>x.id==="C").cells[4],"—");
});
test("vendor quotes keep measured units and hold incompatible or missing bases",()=>{
 const vendor=(price,uom,name)=>csv("sku,title,unit_cost"+(uom===undefined?"":",UOM")+"\n00142,Cable,"+price+(uom===undefined?"":","+uom),name);
 const a=vendor("0.60","FT","North"), b=vendor("1.50","YD","West");
 const conflict=merge([a,b]).rows[0];
 assert.deepEqual(conflict.best,[]);
 assert.deepEqual(conflict.cells.slice(1,4),["$0.6000 / ft","$1.5000 / yd","—"]);
 assert.match(conflict.cells[4],/units of measure/);
 for(const unit of [undefined,"","ROLL","SF"])assert.deepEqual(merge([a,vendor("0.30",unit,"East")]).rows[0].best,[]);
 assert.deepEqual(merge([a,vendor("0.50","feet","West")]).rows[0].best,[2]);
 assert.deepEqual(merge([vendor("3.00","EACH","North"),vendor("3.00","EA","East")]).rows[0].best,[1,2]);
 const bundled=csv("sku,title,case_cost,pack_size,UOM\n00142,Cable,10,20,FT","Case");
 assert.deepEqual(merge([a,bundled]).rows[0].best,[]);
});
test("only comparable measurements yield a gross margin, retail or cost change",()=>{
 const old=csv("sku,unit_cost,unit_of_measure\n00142,0.55,feet");
 const current=csv("sku,unit_cost,UOM\n00142,0.60,FT");
 const yardRetail=csv("sku,retail_price,UOM\n00142,1.50,YD");
 const footRetail=csv("sku,retail_price,UOM\n00142,1.50,foot");
 const held=margin([old,current,yardRetail]).rows[0];
 assert.deepEqual(held.cells.slice(5,7),["—","—"]);
 assert.match(held.cells[1],/Unit cost rose/);
 assert.doesNotMatch(held.cells[1],/Margin falls|Below target/);
 const ready=margin([old,current,footRetail]).rows[0];
 assert.equal(ready.cells[5],"60.00%");
 assert.match(ready.cells[6],/\/ ft$/);
 const oldYard=csv("sku,unit_cost,UOM\n00142,1.20,YD");
 const mixed=margin([oldYard,current,footRetail]).rows[0];
 assert.equal(mixed.cells[5],"60.00%");
 assert.equal(mixed.change,null);
});
