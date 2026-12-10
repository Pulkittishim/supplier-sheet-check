"""Build the public static hub from reviewed content and the checked-in synthetic report."""
from pathlib import Path
import csv, html, json
from urllib.parse import urlencode, quote
from xml.etree import ElementTree as ET
ROOT=Path(__file__).resolve().parent
DIST=ROOT/"dist"
ORIGIN="https://supplier-sheet-check.pulkitmagesh2021.chatgpt.site"
MAIL="pulkitmagesh2021@gmail.com"
esc=lambda s: html.escape(str(s),quote=True)
TOOLS={
"margin":("/tools/margin-audit/","Margin audit","Compare supplier costs with store prices. See where pack changes and price increases affect gross margin."),
"shopify":("/tools/shopify-csv/","Shopify CSV validator","Check variant SKUs, barcodes, handles and prices before importing a product file."),
"merge":("/tools/vendor-merge/","Vendor cost comparison","Line up two or more supplier catalogs and compare costs per unit for matching SKUs.")}
PAGES={}
PLANS=json.loads((ROOT/"checkout.json").read_text(encoding="utf-8"))
TOOL_PLAN={"margin":"audit","shopify":"cleanup","merge":"monthly"}
def link(url,title,cls=""):
    return f'<a class="{esc(cls)}" href="{esc(url)}">{esc(title)}</a>'
def structured(data):
    return json.dumps(data,ensure_ascii=False).replace("<","\\u003c").replace("&","\\u0026")
def email(plan):
    scope = ("I'd like a scope and Net-7 invoice for " + plan +
             ".\n\nFile format and approximate row count: \nStore or POS: \nWhat I need checked: ")
    return "mailto:"+MAIL+"?"+urlencode({"subject":"Supplier Sheet Check audit request — "+plan, "body":scope}, quote_via=quote)
def page(path,title,desc,content,*,scripts=(),schema=None):
    if path in PAGES:raise ValueError("Duplicate route "+path)
    PAGES[path]=title
    url=ORIGIN+path
    js="".join(f'<script defer src="{esc(s)}"></script>' for s in scripts)
    extra_css = '<link rel="stylesheet" href="/assets/worksheets.css">' if "/assets/worksheet.js" in scripts else ""
    ld=f'<script type="application/ld+json">{structured(schema)}</script>' if schema else ""
    body=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'; img-src 'self' data:; connect-src {ORIGIN}/cdn-cgi/challenge-platform/; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>{esc(title)} | Supplier Sheet Check</title><meta name="description" content="{esc(desc)}"><link rel="canonical" href="{url}"><meta property="og:image" content="{ORIGIN}/og-card.png"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Supplier Sheet Check preserves the leading zeros in a sample SKU."><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{esc(title)}"><meta name="twitter:description" content="{esc(desc)}"><meta name="twitter:image" content="{ORIGIN}/og-card.png"><meta name="twitter:image:alt" content="Supplier Sheet Check preserves the leading zeros in a sample SKU."><meta property="og:type" content="website"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{url}"><meta property="og:site_name" content="Supplier Sheet Check"><link rel="icon" href="/assets/mark.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/hub.css">{'<link rel="stylesheet" href="/assets/tools.css">' if '/assets/tool-reader.js' in scripts else ''}{extra_css}{ld}{js}</head>
<body><a class="skip" href="#main">Skip to content</a><header class="mast"><div class="wrap nav"><a class="brand" href="/"><img src="/assets/mark.svg" alt="" width="31" height="31">Supplier Sheet Check</a><nav aria-label="Main"><a href="/#tools">Tools</a><a href="/#guides">Guides</a><a href="/pricing/">Pricing</a></nav></div></header><main class="wrap" id="main">{content}</main>
<footer><div class="wrap foot"><span>Supplier Sheet Check</span><nav aria-label="Footer"><a href="/sample-report/">Sample report</a><a href="/privacy/">Privacy</a><a href="/pricing/">Managed audits</a><a href="https://subcreep-check.pulkitmagesh2021.chatgpt.site/">Check recurring expenses</a></nav></div></footer></body></html>'''
    target=DIST/path.strip("/")/"index.html";target.parent.mkdir(parents=True,exist_ok=True);target.write_text(body,encoding="utf-8")
def heading(tag,title,desc):
    return f'<div class="pagehead"><p class="eyebrow">{esc(tag)}</p><h1>{esc(title)}</h1><p class="dek">{esc(desc)}</p></div>'
def cards():
    return "".join(f'<a class="toolcard" href="{v[0]}"><span class="toolicon" aria-hidden="true">{symbol}</span><h3>{v[1]}</h3><p>{esc(v[2])}</p><span class="cardlink">Open tool <span aria-hidden="true">↗</span></span></a>' for v,symbol in zip(TOOLS.values(),["Δ","▤","⇄"]))
def home(guides,worksheets):
    def group(vert):
        return '<ul class="guidelist">'+''.join("<li>"+link(g["path"],g["title"])+"</li>" for g in guides if g["path"].startswith("/for/")==vert)+'</ul>'
    body='''<section class="hero"><div><p class="eyebrow">Supplier catalog tools</p><h1>Find price changes<br><em>before you import.</em></h1><p class="dek">Audit supplier price changes, catch damaged barcodes and compare unit costs before updating your store.</p><div class="actions"><a class="primary" href="/tools/margin-audit/">Open margin audit</a><a class="textlink" href="/sample-report/">View sample report</a></div></div><aside class="ledger" aria-label="Synthetic case-pack example"><div class="ledgerhead"><span>Price sheet comparison</span><span class="dot" aria-hidden="true"></span></div><h2>CASE-A</h2><p>Illustrative supplier update</p><table><thead><tr><th>Per selling unit</th><th>Previous</th><th>Current</th></tr></thead><tbody><tr><th>Units per case</th><td>10</td><td>6</td></tr><tr><th>Unit cost</th><td>$10.00</td><td>$13.00</td></tr><tr><th>Retail price</th><td>$12.00</td><td>$12.00</td></tr></tbody></table><div class="delta"><span>Gross margin change</span><strong>−25.0 pp</strong></div></aside></section>
<section class="section" id="tools"><div class="sectionhead"><h2>Catalog tools</h2><p>CSV and XLSX · Files stay on this device</p></div><p><a href="#worksheets">Find a worksheet for your distributor or POS</a></p><div class="cards">'''+cards()+'''</div></section>
<section class="section" id="guides"><div class="sectionhead"><h2>Field guides</h2><p>Work through a calculation with editable examples.</p></div><div class="twocol"><div><h3>By catalog problem</h3>'''+group(False)+'</div><div><h3>By industry</h3>'+group(True)+'''</div></div></section>
<details class="legacy" id="check"><summary>Quick single-sheet CSV check</summary><p>Choose a CSV or TSV with a SKU column. Commas, semicolons and tabs are supported. Comparable USD unit costs and retail prices enable margin checks.</p><label for="file">Choose CSV or TSV</label> <input id="file" type="file" accept=".csv,.tsv"><button type="button" id="sample">Try sample data</button><div id="results" aria-live="polite"></div></details>'''
    def sheet_list(items):
        return '<ul class="guidelist">' + "".join("<li>" + link(g["path"],g["title"]) + "</li>" for g in items) + "</ul>"
    body += '<section class="section" id="worksheets"><div class="sectionhead"><h2>Catalog worksheets</h2></div><div class="twocol"><div><h3>Distributor price books</h3>'
    body += sheet_list([g for g in worksheets if not g["mini"].startswith("pos-")])
    body += '</div><div><h3>POS and commerce imports</h3>' + sheet_list([g for g in worksheets if g["mini"].startswith("pos-")]) + '</div></div></section>'
    page("/","Private supplier spreadsheet tools","Audit supplier pricing, validate Shopify imports and compare vendor costs in your browser.",body,scripts=["/assets/tool-reader.js","/checker.js","/ui.js"])
def toolpages():
    for key,(path,name,desc) in TOOLS.items():
        plan=PLANS[TOOL_PLAN[key]]
        upgrade=f'<aside class="st-upgrade"><p>{esc(plan["name"])} · {esc(plan["price"])} {esc(plan["frequency"])}</p>{link(email(plan["name"]),"Net-7 Invoice Request","primary")}</aside>'
        content=heading("Catalog tool",name,desc)+f'<div class="workbench" id="tool-app" data-tool="{key}" data-preset=""></div>'+upgrade
        page(path,name,desc,content+f'<p class="toolfoot">Files are processed locally. {link("/privacy/","How file privacy works")}</p>',scripts=["/assets/tool-reader.js","/assets/tool-engine.js","/assets/tools.js?rev=invoice"])
def guide(g):
    path,title,summary=g["path"],g["title"],g["summary"]
    assert g["steps"] and g["faq"] and g["mini"] and g["preset"]
    items="".join(f'<li>{esc(s)}</li>' for s in g["steps"])
    faq="".join(f'<details><summary>{esc(q["q"])}</summary><p>{esc(q["a"])}</p></details>' for q in g["faq"])
    schema={"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":f["q"],"acceptedAnswer":{"@type":"Answer","text":f["a"]}} for f in g["faq"]]}
    related="".join("<li>"+link(p,guide_titles[p])+"</li>" for p in g["related"] if p in guide_titles)
    src="".join("<li>"+link(s["url"],s["title"])+"</li>" for s in g.get("sources",[]))
    full=TOOLS[g["tool"]]
    body=heading("Industry guide" if path.startswith("/for/") else "Field guide",title,summary)+f'''<div class="guidegrid"><section class="minipanel"><h2>{esc(g["preset"]["title"])}</h2><div id="mini-app" data-mini="{esc(g["mini"])}"></div><script type="application/json" id="mini-preset">{structured(g["preset"])}</script></section><section class="walk"><h2>How to use the result</h2><ol>{items}</ol>{link(full[0],"Open "+full[1],"textlink")}</section></div><section class="narrow faq"><h2>Common questions</h2>{faq}</section><div class="references"><div><h2>Related guides</h2><ul>{related}</ul></div>{'<div><h2>Reference</h2><ul>'+src+'</ul></div>' if src else ''}</div>'''
    page(path,title,summary,body,scripts=["/assets/mini.js"],schema=schema)
def worksheet_guide(g, titles):
    path, title, mode = g["path"], g["title"], g["mini"]
    distributor = mode.startswith("dist-")
    pdf = mode == "pdf-review"
    category = "Distributor calculators" if distributor else ("PDF price-book audit" if pdf else "POS import checks")
    body = '<nav class="workbench-nav" aria-label="Breadcrumb">' + link("/#worksheets", "Catalog worksheets") + ' / ' + esc(category) + '</nav>'
    body += heading(category, title, g["summary"])
    preset = g["preset"]
    body += '<div class="guidegrid"><section class="minipanel"><h2>' + esc(preset["title"]) + '</h2>'
    if preset.get("hint"):
        body += '<p class="sheet-hint">' + esc(preset["hint"]) + '</p>'
    body += '<div id="mini-app" data-mini="' + esc(mode) + '"></div><script type="application/json" id="mini-preset">' + structured(preset) + '</script></section>'
    body += '<section class="walk"><h2>' + ("Read the quote" if distributor else "Work through the example") + '</h2><ol>'
    body += "".join("<li>" + esc(step) + "</li>" for step in g["steps"]) + '</ol></section></div>'
    body += '<section class="narrow faq"><h2>Common questions</h2>'
    for item in g["faq"]:
        body += "<details><summary>" + esc(item["q"]) + "</summary><p>" + esc(item["a"]) + "</p></details>"
    body += '</section><section class="references"><div><h2>Related checks</h2><ul>'
    for route in g["related"]:
        body += "<li>" + link(route,titles[route]) + "</li>"
    body += "</ul></div><div><h2>" + ("Sample files" if pdf else "Sources") + "</h2><ul>"
    body += "".join("<li>"+link(ref["url"],ref["title"])+"</li>" for ref in g["sources"]) + "</ul></div></section>"
    plan = PLANS["audit" if distributor or pdf else "cleanup"]
    body += '<section class="sheet-section"><h2>Request a managed audit</h2><p>' + esc("Describe your files first. We confirm scope and terms by email before issuing an invoice.") + "</p>"
    body += link(email("Opt-in PDF price-book extraction" if pdf else plan["name"]), "Net-7 Invoice Request","primary") + " " + link("/pricing/","View pricing","textlink") + "</section>"
    scripts = ["/assets/distributor.js"] if distributor else ["/assets/tool-reader.js", "/assets/pdf-review.js" if pdf else "/assets/pos.js"]
    schema = {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":item["q"],
              "acceptedAnswer":{"@type":"Answer","text":item["a"]}} for item in g["faq"]]}
    page(path,title,g["summary"],body,schema=schema,scripts=[*scripts,"/assets/worksheet.js"])

def trust():
    pricing=heading("Managed services","Audit pricing","Use the spreadsheet tools for free. Choose a reviewed deliverable below.")
    invoice_terms='<p class="checkout-notice">Once you confirm the scope and invoice, payment is due within 7 days of the invoice date. Mail a business or personal check payable to Pulkit Magesh at 5938 Duvel Street, Ijamsville, MD 21754, or request direct bank transfer or Zelle instructions privately.</p>'
    pricing+='<nav class="plan-menu" aria-label="Compare services"><a href="#audit">$49 audit</a><a href="#cleanup">$299 rescue</a><a href="#monthly">$500/month managed</a><a href="#pdf-extraction">PDF extraction</a></nav><div class="cards pricing">'
    for key,plan in PLANS.items():
        name=plan["name"]
        pricing+=f'<section id="{key}" class="plan"><h2>{esc(name)}</h2><p class="price">{esc(plan["price"])}<small>{esc(plan["frequency"])}</small></p><p>{esc(plan["description"])}</p>{link(email(name),"Net-7 Invoice Request","primary")}</section>'
    pricing+='''</div><section class="sample-excerpt" aria-labelledby="sample-title"><div>
<p class="eyebrow">Sample deliverable · fictional catalog</p><h2 id="sample-title">When a smaller case costs more per item</h2>
<p>SKU <b>CASE-A</b> sells for $12 each. A buyer comparing only the case price would miss a loss on every sale.</p>
<dl><div><dt>Previous pack</dt><dd>10 per case · $10 each</dd></div><div><dt>New pack</dt><dd>6 per case · $13 each</dd></div><div><dt>Gross profit at $12 retail</dt><dd>$2 gain → $1 loss per item</dd></div></dl>
</div><div><h3>Inside your report</h3>
<p><b>$49 audit</b> · The findings CSV flags the $3 unit-cost increase and links it to row 2 of the supplier sheet.</p>
<p><b>$299 rescue</b> · The import file keeps ambiguous items out. In this example, the two DUP-A rows go to manual review.</p>
<p><b>$500/month protection</b> · The change report flags a 25 percentage-point gross-margin drop for CASE-A so the buyer can review retail pricing.</p>
<a class="textlink" href="/sample-report/">Open the sample CSV and one-page PDF</a></div></section>'''
    pricing+=invoice_terms+'<section class="narrow prose"><h2>Start with the scope</h2><p>Choose a service to open a prefilled email. Describe the file format, row count and the decision you need to make. You can start without sharing a file.</p><p>Expect a scope and invoice response within 24 hours. You approve the work and explicitly choose which redacted files to share. The single-sheet audit targets delivery within 24 hours of receiving the agreed file. Larger projects have an agreed delivery date.</p><p>Remove customer names, addresses and order details before sharing. The free tools read CSV and XLSX files entirely on your device.</p></section>'
    pricing += '<section class="narrow prose sheet-section" id="pdf-extraction"><h2>Opt-in PDF price-book extraction</h2><p>Request a clean CSV and margin audit for a messy supplier PDF. Each extracted row keeps its source page. Unreadable identifiers go to Manual Review. Include a previous price list and current retail export if you want a margin comparison.</p><p>This managed service runs outside the browser. We agree on scope and price first. Native PDF text can be read offline. For scans or complex tables, we ask for explicit, document-specific permission before sending page images to OpenAI. An AI-written buyer brief requires separate permission for its summary.</p><p>The free in-browser CSV and XLSX tools process files entirely on your device with zero uploads.</p>' + link(email("Opt-in PDF price-book extraction"),"Net-7 Invoice Request","primary") + " " + link("/supplier-pdf-price-book-to-csv-margin-audit/","Try the extracted-row checker","textlink") + '</section>'
    page("/pricing/","Managed audit pricing","Compare single-sheet audits, catalog cleanup and monthly supplier monitoring. Request a Net-7 invoice by email.",pricing)
    privacy=heading("File handling","Your files stay in your browser.","Selecting a spreadsheet in a tool reads it on your device. The tools make no upload request.")+'''<section class="narrow prose"><h2>During a local check</h2><p>Spreadsheet values are processed in browser memory. The spreadsheet tools use local scripts and do not transmit rows, filenames or findings to this service. Closing or refreshing the page clears its working state. Your original file remains on your device.</p><h2>When you visit the site</h2><p>Your browser requests the public HTML, scripts and styles from the hosting provider. Like other web hosts, the provider can receive connection information such as your IP address. The host may also perform same-origin browser security checks. These tools include no tracking pixels or analytics scripts.</p><h2>When you request a managed audit</h2><p>The email buttons open your mail app. They do not attach a spreadsheet. If you choose to send a file, it travels through email and can be processed separately for the requested audit. Remove customer and payment data before sending. Do not include store passwords or account tokens. For a managed PDF audit, sending a file does not grant permission for external AI processing. We request specific consent before sending page images to OpenAI or using a deterministic summary for a buyer brief.</p></section>'''
    page("/privacy/","Spreadsheet privacy","Learn which operations stay on-device and what happens if you email a file for a managed audit.",privacy)
    data=list(csv.DictReader((DIST/"sample-report/findings.csv").open(encoding="utf-8-sig")))
    table="".join(f'<tr><td>{esc(r["sku"])}</td><td>{esc(r["issue"].replace("_"," "))}</td><td>{esc(r["detail"])}</td></tr>' for r in data)
    body=heading("Verified synthetic example","Sample supplier audit","The local audit engine processed a previous price list, a new supplier workbook and a store export. These sample files contain fictional catalog records.")+f'<div class="actions">{link("/sample-report/summary.pdf","Open one-page PDF","primary")}{link("/sample-report/findings.csv","Download findings CSV","textlink")}</div><section class="section"><h2>{len(data)} findings</h2><p>Several checks may apply to one SKU. Physical source rows are included in the downloadable CSV.</p><div class="scroll" tabindex="0" aria-label="Sample findings"><table class="resulttable"><thead><tr><th>SKU</th><th>Finding</th><th>Detail</th></tr></thead><tbody>{table}</tbody></table></div></section>'
    page("/sample-report/","Sample audit report","Explore the complete synthetic audit, its findings CSV and a printable executive summary.",body)
if __name__=="__main__":
    guides=json.loads((ROOT/"guides.json").read_text(encoding="utf-8-sig"));guide_titles={g["path"]:g["title"] for g in guides}
    worksheets = []
    for file in ("distributor-guides.json","pos-guides.json","pdf-guide.json"):
        value = json.loads((ROOT/file).read_text(encoding="utf-8-sig"))
        worksheets.extend(value if isinstance(value,list) else [value])
    worksheet_titles = {**guide_titles, **{g["path"]:g["title"] for g in worksheets}, **{p:n for p,n,_ in TOOLS.values()}, "/pricing/":"Managed audit pricing","/sample-report/":"Sample supplier audit","/privacy/":"File privacy"}
    home(guides,worksheets);toolpages();trust()
    for g in guides:guide(g)
    for g in worksheets:worksheet_guide(g,worksheet_titles)
    tree=ET.Element("urlset",xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for path in sorted(PAGES):ET.SubElement(ET.SubElement(tree,"url"),"loc").text=ORIGIN+path
    ET.ElementTree(tree).write(DIST/"sitemap.xml",encoding="utf-8",xml_declaration=True)
    (DIST/"robots.txt").write_text("User-agent: *\nAllow: /\nSitemap: "+ORIGIN+"/sitemap.xml\n",encoding="utf-8")
    print(len(PAGES),"canonical pages generated")
