"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const reader=require("./dist/assets/tool-reader.js");
const {margin}=require("./dist/assets/tool-engine.js");
test("quick single-sheet checker preserves supplier row evidence after an Excel separator declaration",()=>{
  const {analyzeParsedSheet}=require("./dist/checker.js");
  const data=reader.csv("sep=;\r\nsku;quantity;unit_cost\r\n00142;1;2.33\r\n1.23E+11;1;2.33");
  const result=analyzeParsedSheet(data);
  assert.equal(result.rows,2);
  assert.ok(result.findings.some(f=>f.sku==="1.23E+11" && f.row===4));
});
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

test("semicolon and tab exports preserve quoted delimiters, embedded newlines and exact money text",async()=>{
  for(const separator of [";","\t"]){
    const source=[["sku","name","unit_cost"].join(separator),
      ["0012",'"Café'+separator+' ""Blue""\r\nLine"',"0.0100"].join(separator),
      ["0013","Pear","12,75"].join(separator)].join("\r\n");
    for(const fileName of separator==="\t"?["suppliers.tsv","suppliers.csv"]:["suppliers.csv"]){
      const book=await reader.open(new File([source],fileName));
      const table=await book.readSheet("CSV");
      assert.deepEqual(table.headers,["sku","name","unit_cost"]);
      assert.deepEqual(table.rows[0].cells.map(c=>c.text),["0012",'Café'+separator+' "Blue"\r\nLine',"0.0100"]);
      assert.equal(table.rows[1].line,4);
      assert.equal(table.rows[1].cells[2].text,"12,75");
    }
  }
});

test("Excel sep= directives preserve original line numbers and UTF-16 BOM input",async()=>{
  for(const separator of [",",";","\t"]){
    const source='"sep='+separator+'"\r\n\r\nsku'+separator+'cost\r\n001'+separator+'"1,230.5000"';
    const le=Buffer.from("\uFEFF"+source,"utf16le");
    for(const bytes of [le,Buffer.from(le).swap16()]){
      const file=await reader.open(new File([bytes],"vendor.csv"));
      const table=await file.readSheet("CSV");
      assert.deepEqual(table.headers,["sku","cost"]);
      assert.equal(table.rows[0].line,4);
      assert.deepEqual(table.rows[0].cells.map(c=>c.text),["001","1,230.5000"]);
    }
  }
  const table=reader.csv("sep=;\nsku;cost\n001;9.00");
  assert.equal(table.rows[0].line,3);
  assert.throws(()=>reader.csv("sep=|\nsku|cost\n001|99"),/separator/i);
  assert.throws(()=>reader.csv("sep=||\nsku||cost\n001||99"),/separator/i);
  assert.throws(()=>reader.csv(Array(129).fill("a").join(";")+"\n"+Array(129).fill("1").join(";")),/column or cell limit/);
});

test("a semicolon export reaches the actual margin checker without changing local monetary notation",()=>{
  const store=reader.csv("sku;retail_price\n001;5.00");
  const supplier=price=>reader.csv("sku;case_cost;pack_size\n001;"+price+";2 units");
  assert.equal(margin([supplier("2.5000"),store]).rows[0].cells[2],"$1.2500");
  const row=margin([supplier("2,50"),store]).rows[0];
  assert.equal(row.cells[2],"—");
});

test("ambiguous header punctuation needs consistent data or an explicit separator",()=>{
  const comma=reader.csv('sku,title; optional,cost\n001,Acme,9.99');
  assert.deepEqual(comma.headers,["sku","title; optional","cost"]);
  const semi=reader.csv('sku;title, optional;cost\n001;Acme;9.99');
  assert.deepEqual(semi.headers,["sku","title, optional","cost"]);
  const quoted=reader.csv('"sku;alt",cost\n001,"9,25"');
  assert.deepEqual(quoted.headers,["sku;alt","cost"]);
  const mixed='sku,title;cost\n001,Acme;9.99';
  assert.throws(()=>reader.csv(mixed),/ambiguous.*separator|separator.*ambiguous/i);
  assert.deepEqual(reader.csv("sep=;\n"+mixed).headers,["sku,title","cost"]);
  assert.deepEqual(reader.csv("sku\n001").rows[0].cells.map(c=>c.text),["001"]);
});
