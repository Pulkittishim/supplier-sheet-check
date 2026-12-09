const {test}=require("node:test");
const assert=require("node:assert/strict");
const guides=require("./distributor-guides.json");
const {evaluate}=require("./dist/assets/distributor.js");

const cases={
  "dist-wheel": {initial:["$26.88","$84.00","68 spokes"], edits:{holes:"101"}, changed:["$84.84","$168.00","99 spokes"], invalid:{holes:"32.5"}},
  "dist-drop": {initial:["$46.00","22.01%","−$11.00"], edits:{recovered:"0",retail:"150"}, changed:["−$13.00","−8.67%","−$21.00"], invalid:{fee:"-2"}},
  "dist-pallet": {initial:["Keystone has the lower","$205.0000","$1624.00"], edits:{qty:"16"}, changed:["Meyer has the lower","$194.5000","$197.0000"], invalid:{qty:"0"}},
  "dist-coil": {initial:["8 complete","4.00 ft","$41.0000"], edits:{reserve:"10",cut:"40"}, changed:["6 complete","0.00 ft","$54.6667"], invalid:{cut:"246"}},
  "dist-portion": {initial:["43 complete","216.00 usable","$1.2558"], edits:{yield:"100",serving:"4"}, changed:["60 complete","0.00 oz remain","$0.9000"], invalid:{yield:"100.000001"}},
  "dist-bin": {initial:["2 master cartons","760 loose","$1.5200"], edits:{bag:"10",target:"80"}, changed:["1 master carton","0 loose","$1.2800"], invalid:{pieces:"1e2"}},
  "dist-pipe": {initial:["5 full","14.00 ft","$390.00"], edits:{feet:"40",rate:"390"}, changed:["2 full","0.00 ft","Quotes tie"], invalid:{stick:"0"}},
  "dist-variety": {initial:["12 complete","$4.6000","$55.20"], edits:{aUse:"1",bUse:"2"}, changed:["6 complete","18 A and 0 B","$5.0000"], invalid:{bUse:"13"}},
  "dist-bottle": {initial:["exact-quantity order","$217.00","7 bottles"], edits:{need:"24",fee:"999"}, changed:["Exact full-case","$288.00","0 bottles"], invalid:{size:"12.5"}}
};
for(const guide of guides){
  const mode=guide.mini, spec=cases[mode];
  const original=Object.fromEntries(guide.preset.fields.map(field=>[field.key,field.value]));
  for(const [stage,edit,wanted] of [["published example",{},spec.initial],["edited input",spec.edits,spec.changed]]){
    test(mode+" "+stage,()=>{
      const results=evaluate(mode,{...original,...edit}).join("\n");
      for(const required of wanted) assert.ok(results.includes(required),results+" should include "+required);
    });
  }
  test(mode+" rejects invalid units or bounds",()=>assert.throws(()=>evaluate(mode,{...original,...spec.invalid})));
}
test("nine independent modes and distinct questions",()=>{
  assert.equal(guides.length,9);
  assert.equal(new Set(guides.map(g=>g.mini)).size,9);
  const qs=guides.flatMap(g=>g.faq.map(f=>f.q));
  assert.equal(new Set(qs).size,qs.length);
});
test("subcent differences decide the pallet quote before display rounding",()=>{
  const result=evaluate("dist-pallet",{qty:"100000",partA:"1",freightA:"0.01",partB:"1",freightB:"0"});
  assert.equal(result[0],"Keystone has the lower delivered cost");
});
