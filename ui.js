"use strict";
const file = document.querySelector("#file");
const result = document.querySelector("#results");
let run = 0;
function show(text, name) {
  try {
    const report = analyzeParsedSheet(SheetReader.csv(text, name));
    result.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = name + " · " + report.rows + " rows · " + report.findings.length + " findings";
    result.append(title);
    const list = document.createElement("ul");
    for (const item of report.findings.slice(0, 100)) {
      const li = document.createElement("li");
      li.textContent = "Row " + item.row + " · " + (item.sku || "Missing SKU") + " · " + item.issue.replaceAll("_", " ");
      const detail = document.createElement("small");
      detail.textContent = item.detail;
      li.append(detail); list.append(li);
    }
    result.append(list);
    if (report.findings.length > 100) result.append("Showing the first 100 findings.");
    if (!report.findings.length) result.append("No issues found by the available checks.");
  } catch (err) { result.textContent = err.message; }
}
file.addEventListener("change", async () => {
  const token = ++run;
  const f = file.files[0]; if (!f) return;
  if (f.size > 2 * 1024 * 1024) { result.textContent = "Choose a CSV up to 2 MiB."; file.value=""; return; }
  try { const data = SheetReader.decodeCSV(new Uint8Array(await f.arrayBuffer())); if (run===token) show(data, f.name); }
  catch { if (run===token) result.textContent = "Save the file as UTF-8 or BOM-marked UTF-16 and try again."; }
  if(run===token)file.value="";
});
document.querySelector("#sample").addEventListener("click", () => {
  ++run;file.value="";
  show("sku,old_unit_cost,unit_cost,retail_price,old_pack_size,pack_size\nKIT-042,12,15,24,6,6\n7.01E+11,4,4,9,1,1\nF-18,8,8,14,6,12\n", "Synthetic sample");
});
