# Supplier Sheet Check

[![Release test record](release-tests.svg)](REPRODUCIBILITY.md)

Check what changed in a supplier catalog before importing it. Compare case and unit costs, spot margins that shrank and quarantine damaged identifiers such as `1.23E+11`. CSV and XLSX files are read on your device.

[Open the checker and worksheets](https://supplier-sheet-check.pulkitmagesh2021.chatgpt.site/)

[See the sample supplier audit](https://supplier-sheet-check.pulkitmagesh2021.chatgpt.site/pricing/). The fictional case change shows how to trace a loss back to the source row before changing a store price.

![Supplier Sheet Check home page with its three catalog tools](https://github.com/user-attachments/assets/13a4c526-7708-4d3c-9660-7e83f84309f0)

## Try a small price change

Open the margin audit. Use `supplier-costs.csv` for the vendor file and `store-retail.csv` for the store file. The fictional SKU `00451` costs $120.00 for 12 units. At $16.00 retail, its $10.00 unit cost gives a gross margin of **37.50%**. Review the scientific-notation identifier separately; the missing original digits cannot be recovered by formatting.

![A live bicycle distributor worksheet using a fictional wheel-parts example](https://github.com/user-attachments/assets/fe580646-9625-4c53-8348-2e0c393f4028)

## Run locally

Use Python 3.10+ and a current Node.js LTS. The build uses Python's standard library and the tests use Node's built-in test runner. The [self-contained source release](source_release.py) includes the original images, synthetic fixtures and tests. No package installation or API key is required.

```sh
python source_release.py checkout
cd checkout
python -B build.py
npm test
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:8000/`. The 52-page static hub includes three catalog tools, distributor and POS worksheets, and a synthetic sample report. `tool-reader.js` decodes CSV and workbook inputs locally. `tool-engine.js` implements SKU alignment, pack conversion and gross-margin checks. The synthetic CSVs and PDFs in this repository contain invented records.

## How to verify zero uploads

1. Open a tool and wait for the page assets to load. In DevTools → Network, select **All** and clear the log.
2. Disconnect Wi-Fi or choose **Offline**. Pick a synthetic CSV or XLSX, confirm the sheet and mappings, then run the check.
3. Local parsing, results and downloads continue to work. No HTTP or WebSocket request should appear while processing the file.

## Arithmetic and material limits

The main margin engine represents decimal input as integer fractions using JavaScript `BigInt`. It divides comparable units before rounding the displayed amount or percentage. Leading zeros are part of an identifier. Uncertain pack quantities, damaged barcodes and unmatched SKUs go to manual review. See the [single-sheet checker contract](CONTRACT.md) for that checker's limits.

The browser tool does not modify a catalog, upload a spreadsheet or write to a POS. Compare proposed changes with the original price book before importing them.

For cable, a quote of $0.60 per foot and another of $1.50 per yard are shown with their units. The comparison holds the ranking until the quotes share a selling unit. Margin results likewise require a compatible retail basis.

Tab-separated and semicolon-delimited exports are supported by the supplier tools. The tests cover quoted delimiters, embedded newlines, UTF-16 text and nested case quantities. If an import needs another file, finish selecting it before checking the results.

[Reporting an issue](SECURITY.md) · [Contribution guide](CONTRIBUTING.md) · [MIT license](LICENSE)
