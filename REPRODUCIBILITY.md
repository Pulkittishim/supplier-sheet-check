# Release test record for v1.0.3

The public source was copied into an empty directory and built with Python 3.12.7. Node.js v24.22.1 ran the full suite on December 10, 2026 UTC. The build wrote 52 HTML pages. All 71 tests passed with zero failures, skips or cancellations. This record describes that release run.

## Reproduce from the downloaded repository

```sh
python source_release.py checkout
cd checkout
python -B build.py
node --test tests.cjs test-tools.cjs test-formats.cjs test-mini.cjs test-distributor.cjs test-pos.cjs test-pdf-review.cjs
```

The SHA-256 digest of `tool-engine.js` in the portable source is `41c56b8e29e5240106f108324282b162893a11ae187a58dd652b520e3fbd1bde`. The package verifies its compressed contents before extraction. All sample records in the suite are synthetic.
