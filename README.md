# Supplier Sheet Check

Check what changed in a supplier catalog before importing it. Compare case and unit costs, spot margins that shrank and quarantine damaged identifiers such as `1.23E+11`. CSV and XLSX files are read on your device.

[Open the checker and worksheets](https://supplier-sheet-check.pulkitmagesh2021.chatgpt.site/)

![Supplier Sheet Check home page with its three catalog tools](https://github.com/user-attachments/assets/1b5dc8e2-e40b-45c7-9672-0c46d6e33f38)

## Try a small price change

Open the margin audit. Use `supplier-costs.csv` for the vendor file and `store-retail.csv` for the store file. The fictional SKU `00451` costs $120.00 for 12 units. At $16.00 retail, its $10.00 unit cost gives a gross margin of **37.50%**. Review the scientific-notation identifier separately; the missing original digits cannot be recovered by formatting.

![A live bicycle distributor worksheet using a fictional wheel-parts example](https://github.com/user-attachments/assets/b8f6e515-6c3d-407f-b30a-a884e7e110aa)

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

[Reporting an issue](SECURITY.md) · [Contribution guide](CONTRIBUTING.md) · [MIT license](LICENSE)
