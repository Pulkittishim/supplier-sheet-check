"""Build the static site locally using only the Python standard library."""
from pathlib import Path
from shutil import copyfile
from runpy import run_path

ROOT = Path(__file__).resolve().parent
ASSETS = {
    "distributor.js": "assets/distributor.js",
    "hub.css": "assets/hub.css",
    "mark.svg": "assets/mark.svg",
    "mini.js": "assets/mini.js",
    "pdf-review.js": "assets/pdf-review.js",
    "pos.js": "assets/pos.js",
    "tool-engine.js": "assets/tool-engine.js",
    "tool-reader.js": "assets/tool-reader.js",
    "tools.css": "assets/tools.css",
    "tools.js": "assets/tools.js",
    "worksheet.js": "assets/worksheet.js",
    "worksheets.css": "assets/worksheets.css",
    "style.css": "style.css",
    "ui.js": "ui.js",
    "checker.js": "checker.js",
    "og-card.png": "og-card.png",
    "findings.csv": "sample-report/findings.csv",
    "price-book-extracted.csv": "sample-report/price-book-extracted.csv",
    "summary.pdf": "sample-report/summary.pdf",
    "synthetic-price-book.pdf": "sample-report/synthetic-price-book.pdf"
}

if __name__ == "__main__":
    for source, relative in ASSETS.items():
        output = ROOT / "dist" / relative
        output.parent.mkdir(exist_ok=True, parents=True)
        copyfile(ROOT / source, output)
    run_path(str(ROOT / "make_pages.py"), run_name="__main__")
