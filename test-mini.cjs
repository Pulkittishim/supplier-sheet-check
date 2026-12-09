const {test}=require("node:test");
const assert=require("node:assert/strict");
const {evaluate}=require("./dist/assets/mini.js");
const guides=require("./guides.json");

test("every embedded example has actionable output, distinct FAQs, and live internal destinations",()=>{
  const paths=new Set(guides.map(g=>g.path));
  assert.ok(paths.size>=22);
  assert.equal(paths.size,guides.length);
  for(const guide of guides){
    assert.ok(guide.steps.length>=3);
    assert.ok(guide.faq.length>=2);
    assert.ok(guide.related.every(path=>paths.has(path)));
    const data=Object.fromEntries(guide.preset.fields.map(f=>[f.key,f.value]));
    const result=evaluate(guide.mini,data);
    assert.ok(result.length>=2);
    assert.ok(result.every(line=>typeof line==="string" && line.trim().length>0));
  }
  assert.equal(new Set(guides.flatMap(g=>g.faq.map(f=>f.a))).size,guides.flatMap(g=>g.faq).length);
});

test("fixed retail calculation normalizes the case before calculating percentage points",()=>{
  const output=evaluate("erosion",{cost1:"120",qty1:"10",cost2:"15",qty2:"1",retail:"24"}).join(" ");
  assert.match(output,/37\.50%/);
  assert.match(output,/−12\.50 percentage points/);
  assert.match(evaluate("pack",{cost1:"18.60",qty1:"24"})[0],/\$0\.7750/);
});

test("quote ranking uses full precision even when displayed unit costs round to the same value",()=>{
  assert.match(evaluate("quotes",{cost1:"1",qty1:"100000",cost2:"1.000001",qty2:"100000"})[0],/^First quote/);
  assert.match(evaluate("quotes",{cost1:"1.00",qty1:"5",cost2:"2.00",qty2:"10"})[0],/Equal/);
  assert.throws(()=>evaluate("pack",{cost1:"12",qty1:"0"}),/positive whole number/);
  assert.throws(()=>evaluate("margin",{cost:"1",retail:"0"}),/greater than zero/);
});
test("barcodes retain character identity and check digits",()=>{
  assert.equal(evaluate("barcode",{value:"012345678905"})[0],"Check digit matches");
  assert.equal(evaluate("barcode",{value:"012345678906"})[0],"Check digit mismatch");
  assert.match(evaluate("barcode",{value:"1.23E+11"})[0],/Scientific notation/);
  assert.match(evaluate("identity",{left:"0001",right:"1"})[0],/Leading-zero/);
  assert.match(evaluate("identity",{left:"AX8",right:"AX8\u00a0"})[0],/Visually similar/);
});
test("formula prefixes and variant distinctions",()=>{
  for(const value of ["=1","+t","-t","@t","\tX","\rX","\u00a0=1"]) assert.match(evaluate("formula",{value})[0],/Review/);
  assert.match(evaluate("formula",{value:"AX-14"})[0],/No leading/);
  const pair={handle1:"mug",sku1:"01",option1:"red",handle2:"mug",sku2:"02",option2:"blue"};
  assert.match(evaluate("variants",pair)[0],/Distinct options/);
  assert.match(evaluate("variants",{...pair,sku2:"01"})[0],/Repeated variant SKU/);
  assert.match(evaluate("variants",{...pair,option2:"red"})[0],/Repeated handle and option/);
});

test("Shopify exponent comparison never approves an identifier solely from its displayed precision",()=>{
  const value=(seen,source)=>evaluate("shop-barcode-source",{seen,source})[0];
  assert.match(value("1.23E+11","123456789012"),/Consistent with rounding/);
  assert.match(value("1.23E+11","123499999999"),/Consistent with rounding/);
  assert.match(value("1.23E+11","123500000000"),/disagrees/);
  assert.match(value("1.23E+11","012345678901"),/disagrees/);
  assert.match(value("001234567890","001234567890"),/Exact source-text/);
  assert.match(value("1234567890","001234567890"),/strings differ/);
  assert.match(value("1.20E+1","12"),/Consistent with rounding/);
  assert.throws(()=>value("1.23E+11","1.23E+11"),/confirmed barcode/);
  assert.throws(()=>value("1E9999","123"),/scientific-notation/);
});
test("Shopify duplicate check respects all three option positions and product grouping",()=>{
  const row={handle1:"shirt",handle2:"shirt",option11:"Navy",option21:"Navy",option12:"Small",option22:"Small",option13:"Tall",option23:"Tall"};
  const check=(v)=>evaluate("handle-options",{...row,...v})[0];
  assert.match(check({}),/Repeated handle and complete/);
  assert.match(check({option23:"Standard"}),/Distinct option tuples/);
  assert.match(check({handle2:"shirt-two"}),/Different product handles/);
  assert.match(check({option12:"",option22:""}),/Check the option columns/);
  assert.match(check({option23:""}),/Check the option columns/);
  assert.match(check({option11:"Navy "}),/Whitespace/);
  assert.match(check({option12:"",option13:"",option22:"",option23:""}),/Repeated handle and complete/);
});
test("GTIN-12 source must pass its own check digit before a missing-zero diagnosis",()=>{
  const check=(seen,source)=>evaluate("excel-gtin12",{seen,source})[0];
  assert.match(check("12345678905","012345678905"),/Only leading zeros/);
  assert.match(check("012345678905","012345678905"),/All 12 digits/);
  assert.match(check("12345678906","012345678905"),/beyond leading zeros/);
  assert.match(check("12345678906","012345678906"),/Source check digit fails/);
  assert.throws(()=>check("12345678905","0012345678905"),/exactly 12/);
  assert.throws(()=>check("1.23E+11","012345678905"),/digits/);
});
test("grocery quotes independently report cheaper case, higher unit cost and lower margin",()=>{
  const v={cost1:"36.00",qty1:"12",cost2:"30",qty2:"8",retail:"5"};
  const result=evaluate("grocery-repack",v).join(" ");
  assert.match(result,/\$3\.0000 → \$3\.7500/);
  assert.match(result,/25\.00%/);assert.match(result,/40\.00% → 25\.00%/);
  assert.match(evaluate("grocery-repack",{...v,cost1:"0"}).join(" "),/positive baseline/);
  assert.throws(()=>evaluate("grocery-repack",{...v,qty2:"1.5"}),/positive whole/);
});
test("bottle quote compares unit margin only when volumes agree exactly",()=>{
  const v={cost1:"144.00",qty1:"12",ml1:"750",cost2:"81",qty2:"6",ml2:"750",retail:"20"};
  const result=evaluate("bottle-margin",v).join(" ");
  assert.match(result,/40\.00% → 32\.50%/);assert.match(result,/−7\.50 percentage points/);
  const different=evaluate("bottle-margin",{...v,ml2:"1000"}).join(" ");
  assert.match(different,/comparison withheld/);assert.match(different,/\$16\.0000 and \$13\.5000/);
  assert.doesNotMatch(different,/percentage points/);
  assert.throws(()=>evaluate("bottle-margin",{...v,ml2:"0"}),/positive whole/);
});
