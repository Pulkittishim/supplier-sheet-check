'use strict';
/*
 * Browser CSV checker. Pure JavaScript: no network, storage, DOM or dependencies.
 * analyzeCsv(text) -> { rows, findings: [{ row, sku, issue, detail }] }
 * `row` is the physical line where the record starts (header is line 1).
 * Throws Error (with .code) on malformed CSV, ambiguous headers or over-limit input.
 */
(function () {
  var MAX_BYTES = 2 * 1024 * 1024;
  var MAX_ROWS = 12000;

  var HEADER_ALIASES = {
    'sku': 'sku',
    'currency': 'currency',
    'currency code': 'currency',
    'variant sku': 'sku',
    'product sku': 'sku',
    'unit cost': 'unit_cost',
    'cost per item': 'unit_cost',
    'retail price': 'retail_price',
    'variant price': 'retail_price',
    'old unit cost': 'old_unit_cost',
    'pack size': 'pack_size',
    'old pack size': 'old_pack_size'
  };

  function fail(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  function utf8Length(str) {
    var n = 0;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }

  // RFC 4180 parser. Returns [{ line, cells }] for non-blank records.
  function parseCsv(text) {
    var records = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var afterQuote = false;
    var started = false;
    var rowQuoted = false;
    var line = 1;
    var startLine = 1;
    var i = 0;

    function endField() {
      row.push(field);
      field = '';
      afterQuote = false;
      started = false;
    }
    function endRecord() {
      endField();
      var blank = row.length === 1 && row[0] === '' && !rowQuoted;
      if (!blank) {
        records.push({ line: startLine, cells: row });
        if (records.length > MAX_ROWS + 1) throw fail('TOO_MANY_ROWS', 'More than ' + MAX_ROWS + ' data rows');
      }
      row = [];
      rowQuoted = false;
    }

    while (i < text.length) {
      var c = text.charAt(i);
      if (inQuotes) {
        if (c === '"') {
          if (text.charAt(i + 1) === '"') { field += '"'; i += 2; continue; }
          inQuotes = false;
          afterQuote = true;
          i++;
          continue;
        }
        if (c === '\r' && text.charAt(i + 1) === '\n') { field += '\r\n'; line++; i += 2; continue; }
        if (c === '\n' || c === '\r') line++;
        field += c;
        i++;
        continue;
      }
      if (c === ',') {
        endField();
        i++;
      } else if (c === '\r' || c === '\n') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        endRecord();
        line++;
        startLine = line;
        i++;
      } else if (afterQuote) {
        throw fail('MALFORMED_CSV', 'Unexpected character after closing quote on line ' + line);
      } else if (c === '"') {
        if (started) throw fail('MALFORMED_CSV', 'Quote inside unquoted field on line ' + line);
        inQuotes = true;
        started = true;
        rowQuoted = true;
        i++;
      } else {
        field += c;
        started = true;
        i++;
      }
    }
    if (inQuotes) throw fail('MALFORMED_CSV', 'Unterminated quoted field starting before line ' + (line + 1));
    if (field !== '' || row.length > 0 || started) endRecord();
    return records;
  }

  function mapHeaders(cells) {
    var index = {};
    cells.forEach(function (raw, i) {
      var key = String(raw).trim().toLowerCase().replace(/[\s_]+/g, ' ');
      var canon = Object.prototype.hasOwnProperty.call(HEADER_ALIASES, key) ? HEADER_ALIASES[key] : null;
      if (!canon) return;
      if (Object.prototype.hasOwnProperty.call(index, canon)) {
        throw fail('AMBIGUOUS_HEADER', 'Ambiguous duplicate column for ' + canon);
      }
      index[canon] = i;
    });
    if (!Object.prototype.hasOwnProperty.call(index, 'sku')) throw fail('MISSING_SKU_COLUMN', 'Required sku column not found');
    return index;
  }

  // ---- exact decimal / rational helpers (BigInt) ----
  function parseMoney(raw) {
    var s = String(raw).trim();
    var m = /^\$?(\d{1,30})(?:\.(\d{1,30}))?$/.exec(s);
    if (!m) return null;
    var frac = m[2] || '';
    return { n: BigInt(m[1] + frac), d: BigInt('1' + new Array(frac.length + 1).join('0')) };
  }
  function parsePack(raw) {
    var s = String(raw).trim();
    if (!/^[1-9]\d{0,8}$/.test(s)) return null;
    return BigInt(s);
  }
  function sub(a, b) { return { n: a.n * b.d - b.n * a.d, d: a.d * b.d }; }
  function cmp(a, b) { var l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : l > r ? 1 : 0; }
  function fmt(r, places) {
    var neg = r.n < 0n;
    var abs = neg ? -r.n : r.n;
    var scale = 10n ** BigInt(places);
    var q = (2n * abs * scale + r.d) / (2n * r.d); // round half up
    var s = q.toString();
    if (places > 0) {
      while (s.length <= places) s = '0' + s;
      s = s.slice(0, s.length - places) + '.' + s.slice(s.length - places);
    }
    return (neg && q !== 0n ? '-' : '') + s;
  }

  var FORMULA_RE = /^[=+\-@\t\r]/;
  var EXPONENT_RE = /^[+-]?\d+(?:\.\d*)?e[+-]?\d+$/i;

  function collisionKey(sku) {
    return sku.trim().toLowerCase().replace(/^0+(?=.)/, '');
  }

  function cell(cells, index, name) {
    return Object.prototype.hasOwnProperty.call(index, name) ? cells[index[name]] : '';
  }

  // Returns financial findings as [{issue, detail}] or [] when inputs are not fully valid.
  function financialFindings(cells, index) {
    var out = [];
    var currency = cell(cells, index, 'currency').trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(index, 'currency') && currency !== 'USD') {
      return [{issue:'currency_review',detail:'Confirm comparable USD amounts before using the financial checks.'}];
    }
    var costRaw = cell(cells, index, 'unit_cost');
    var priceRaw = cell(cells, index, 'retail_price');
    var cost = costRaw.trim() === '' ? null : parseMoney(costRaw);
    var price = priceRaw.trim() === '' ? null : parseMoney(priceRaw);

    var oldRaw = cell(cells, index, 'old_unit_cost').trim();
    var oldCost = oldRaw ? parseMoney(oldRaw) : null;
    var currentPack = cell(cells, index, 'pack_size').trim();
    var previousPack = cell(cells, index, 'old_pack_size').trim();
    var changed = currentPack && previousPack && parsePack(currentPack) && parsePack(previousPack) && parsePack(currentPack) !== parsePack(previousPack);
    if (changed) out.push({issue:'pack_change',detail:'Pack changed from ' + previousPack + ' to ' + currentPack + ' units. Verify the selling basis before comparing prices.'});
    if ((currentPack && !parsePack(currentPack)) || (previousPack && !parsePack(previousPack)) ||
        (Boolean(previousPack) !== Boolean(currentPack) && oldRaw)) {
      out.push({issue:'pack_review',detail:'Verify the pack basis before comparing amounts.'});
      return out;
    }
    if ((costRaw.trim() && !cost) || (priceRaw.trim() && (!price || price.n === 0n)) || (oldRaw && !oldCost)) {
      out.push({issue:'amount_review',detail:'Confirm a valid USD amount and a positive retail price.'});
      return out;
    }
    if (changed) return out;
    if (cost && price && cmp(price,cost)<0) out.push({issue:'negative_gross_margin',detail:'Unit cost exceeds the supplied retail price.'});
    if (!cost || !oldCost) return out;
    var oldEq = oldCost;
    var diff = sub(cost, oldEq);
    if (diff.n <= 0n) return out;
    out.push({issue:'unit_cost_increase',detail:'Unit cost rose from ' + fmt(oldEq,4) + ' to ' + fmt(cost,4) + ' USD (+' + fmt(diff,4) + ' per selling unit).'});
    if (price && price.n > 0n) {
      // margin drop in percentage points = 100 * (cost - oldEq) / price
      var pp = { n: 100n * diff.n * price.d, d: diff.d * price.n };
      var newMargin = sub({ n: 1n, d: 1n }, { n: cost.n * price.d, d: cost.d * price.n });
      var oldMargin = sub({ n: 1n, d: 1n }, { n: oldEq.n * price.d, d: oldEq.d * price.n });
      out.push({
        issue: 'margin_erosion',
        detail: 'At the supplied retail price, gross margin falls ' + fmt(pp, 2) + ' percentage points (' +
          fmt({ n: oldMargin.n * 100n, d: oldMargin.d }, 2) + '% -> ' +
          fmt({ n: newMargin.n * 100n, d: newMargin.d }, 2) + '%)'
      });
    }
    return out;
  }

  function analyzeCsv(text) {
    if (typeof text !== 'string') throw fail('INVALID_INPUT', 'Input must be a string');
    if (utf8Length(text) > MAX_BYTES) throw fail('INPUT_TOO_LARGE', 'Input exceeds 2 MiB');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

    return analyzeRecords(parseCsv(text));
  }

  function analyzeParsedSheet(table) {
    if (!Array.isArray(table.headers) || !Array.isArray(table.rows)) throw fail('INVALID_INPUT', 'Choose a delimited supplier sheet');
    if (table.rows.length > MAX_ROWS) throw fail('TOO_MANY_ROWS', 'More than ' + MAX_ROWS + ' data rows');
    var records = [{cells:table.headers}].concat(table.rows.map(function(row) {
      return {line:row.line, cells:row.cells.map(function(cell) { return cell.text; })};
    }));
    return analyzeRecords(records);
  }

  function analyzeRecords(records) {
    if (records.length === 0) throw fail('EMPTY_INPUT', 'No header row found');
    var index = mapHeaders(records[0].cells);
    var width = records[0].cells.length;
    var data = records.slice(1);
    if (data.length > MAX_ROWS) throw fail('TOO_MANY_ROWS', 'More than ' + MAX_ROWS + ' data rows');

    var findings = [];
    var quarantined = new Array(data.length);
    var exactCount = Object.create(null);
    var keyGroups = new Map();

    data.forEach(function (rec, i) {
      if (rec.cells.length !== width) {
        throw fail('MALFORMED_CSV', 'Line ' + rec.line + ' has ' + rec.cells.length + ' fields, expected ' + width);
      }
      var sku = rec.cells[index.sku];
      var trimmed = sku.trim();
      if (trimmed === '') {
        quarantined[i] = true;
        findings.push({ row: rec.line, sku: sku, issue: 'missing_sku', detail: 'SKU is empty' });
        return;
      }
      if (FORMULA_RE.test(sku) || FORMULA_RE.test(sku.trimStart())) {
        quarantined[i] = true;
        findings.push({ row: rec.line, sku: sku, issue: 'formula_sku', detail: 'SKU begins with a spreadsheet formula character' });
        return;
      }
      if (EXPONENT_RE.test(trimmed)) {
        quarantined[i] = true;
        findings.push({ row: rec.line, sku: sku, issue: 'exponential_sku', detail: 'SKU looks like scientific notation and may have lost digits' });
        return;
      }
      exactCount[sku] = (exactCount[sku] || 0) + 1;
      var key = collisionKey(sku);
      if (!keyGroups.has(key)) keyGroups.set(key, new Set());
      keyGroups.get(key).add(sku);
    });

    data.forEach(function (rec, i) {
      var sku = rec.cells[index.sku];
      if (quarantined[i]) return;
      if (exactCount[sku] > 1) {
        quarantined[i] = true;
        findings.push({ row: rec.line, sku: sku, issue: 'duplicate_sku', detail: 'SKU appears ' + exactCount[sku] + ' times' });
        return;
      }
      var group = keyGroups.get(collisionKey(sku));
      if (group.size > 1) {
        quarantined[i] = true;
        findings.push({ row: rec.line, sku: sku, issue: 'near_colliding_sku', detail: 'Multiple distinct codes differ only by letter case, spacing or leading zeroes.' });
      }
    });

    data.forEach(function (rec, i) {
      if (quarantined[i]) return;
      financialFindings(rec.cells, index).forEach(function (f) {
        findings.push({ row: rec.line, sku: rec.cells[index.sku], issue: f.issue, detail: f.detail });
      });
    });

    findings.sort(function (a, b) { return a.row - b.row; });
    return { rows: data.length, findings: findings };
  }

  globalThis.analyzeCsv = analyzeCsv;
  globalThis.analyzeParsedSheet = analyzeParsedSheet;
  if (typeof module !== 'undefined' && module.exports) module.exports = { analyzeCsv: analyzeCsv, analyzeParsedSheet: analyzeParsedSheet };
})();
