const {test}=require("node:test"); const assert=require("node:assert/strict"); const {analyzeCsv}=require("./dist/checker.js");
test("physical rows and exact unit arithmetic",()=>{let r=analyzeCsv('sku,desc,old_unit_cost,unit_cost,retail_price\r\nA,"a\nb",0.10,0.30,1.00\r\n1.2E+8,x,2,3,4');assert.equal(r.rows,2);assert.ok(r.findings.some(f=>f.issue==="margin_erosion"&&f.detail.includes("20.00")));assert.ok(r.findings.some(f=>f.row===4&&f.issue==="exponential_sku"))});
test("quarantines duplicate and near collisions",()=>{let r=analyzeCsv('sku,unit_cost,retail_price\n001,6,3\n1,6,3\nD,5,2\nD,5,2');assert.equal(r.findings.length,4);assert.ok(r.findings.every(f=>f.issue.endsWith("sku")))});
test("aliases and malformed input",()=>{assert.throws(()=>analyzeCsv("sku,Variant SKU\nx,x"));assert.throws(()=>analyzeCsv('sku\n"bad'));assert.equal(analyzeCsv("Variant SKU\n000123").rows,1)});

test("only compares known currency and comparable packs",()=>{for(const row of ["EUR,1,1","USD,6,12"]){let f=analyzeCsv("sku,unit_cost,old_unit_cost,retail_price,currency,pack_size,old_pack_size\nA,12,9,18,"+row).findings;assert.equal(f.length,1);assert.ok(["currency_review","pack_change"].includes(f[0].issue));}});
test("supplier codes may match JS property names",()=>{assert.equal(analyzeCsv("sku\n__proto__\nconstructor").rows,2)});
