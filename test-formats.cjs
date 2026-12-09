"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const reader=require("./dist/assets/tool-reader.js");
const {margin}=require("./dist/assets/tool-engine.js");
test("UTF-8 and BOM-marked UTF-16 in both byte orders preserve SKU zeros and non-ASCII text",async()=>{
  const source="sku,title,unit_cost\r\n0029,Café,1.70";
  const little=Buffer.from("\uFEFF"+source,"utf16le");
  for(const bytes of [Buffer.from("\uFEFF"+source),little,Buffer.from(little).swap16()]){
    const file=new File([bytes],"sample.csv"), book=await reader.open(file);
    const result=await book.readSheet("CSV");
    assert.deepEqual(result.rows[0].cells.map(x=>x.text),["0029","Café","1.70"]);
  }
  assert.throws(()=>reader.decodeCSV(Uint8Array.from([0xff,0xfe,0x41])),/encoded|encoding/i);
  assert.throws(()=>reader.decodeCSV(Buffer.from(source,"utf16le")),/byte-order mark/);
});
test("nested count-based cases compare as eaches; unlabeled measures stay in review",()=>{
  const store=reader.csv("sku,retail_price\n001,25.00");
  for(const pack of ["12 units","12 ea/cs","case of 12 pieces","2 packs of 6 ea","2 × 6 units"]){
    const row=margin([reader.csv("sku,case_cost,pack_size\n001,120.00,"+pack),store]).rows[0];
    assert.equal(row.cells[2],"$10.0000",pack);
  }
  for(const pack of ["2 x 6","12 x 16 oz","2 cases + bonus","0 ea","6/12","1.5 pieces"]){
    const row=margin([reader.csv("sku,case_cost,pack_size\n001,120.00,"+pack),store]).rows[0];
    assert.match(row.cells[1],/Invalid pack/);assert.equal(row.cells[2],"—");
  }
});
