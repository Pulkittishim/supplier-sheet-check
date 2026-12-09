const {test}=require("node:test");
const assert=require("node:assert/strict");
const {csv}=require("./dist/assets/tool-reader.js");
const {evaluate}=require("./dist/assets/pdf-review.js");
const sample=require("./pdf-guide.json").preset.csv;
test("scanned price book keeps page, text identifier and quarantine",()=>{
  const result=evaluate("pdf-review",csv(sample));
  assert.equal(result[0],"2 ready for comparison · 1 in Manual Review");
  assert.match(result[1],/PDF p\. 1 · 00451 · \$13\.00/);
  assert.match(result[3],/PDF p\. 2 · Manual Review/);
  assert.doesNotMatch(result[3],/per unit/);
});
test("unresolved, unpriced and colliding identifiers cannot be cleared",()=>{
  for(const change of ["missing,42.00,6,CAD,2,ok","missing,42.00,6,USD,0,ok","missing,42.00,0,USD,2,ok","missing,42.00,6,USD,2,review"]){
    const result=evaluate("pdf-review",csv(sample+"\nOTHER,"+change));
    assert.match(result.at(-1),/Manual Review/);
  }
  const table=csv(sample+"\n451,other,2.00,3,USD,1,ok");
  assert.match(evaluate("pdf-review",table)[1],/leading-zero collision/);
  assert.throws(()=>evaluate("pdf-review",csv("sku,sku\n1,1")),/exactly one/);
});
