import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeBarcode, findProduct, describeResult, latestTest, referenceLevel, METALS } from '../app/lib.js';

const { products } = JSON.parse(readFileSync(new URL('../app/data/sample-products.json', import.meta.url)));

test('normalizeBarcode strips non-digits and folds EAN-13 with leading 0 to UPC-A', () => {
  assert.equal(normalizeBarcode(' 0 00000-000017 '), '000000000017');
  assert.equal(normalizeBarcode('0000000000017'), '000000000017');
  assert.equal(normalizeBarcode('123'), null);
  assert.equal(normalizeBarcode(''), null);
});

test('findProduct matches sample barcodes and returns null for unknown', () => {
  assert.equal(findProduct(products, '000000000024').brand, 'Demo Brand B');
  assert.equal(findProduct(products, '999999999999'), null);
});

test('non-detect is distinct from missing and never gets a percentage', () => {
  const nd = describeResult('lead', { detected: false, valuePpb: null, lodPpb: 2 }, 'fruit');
  assert.equal(nd.status, 'non_detect');
  assert.equal(nd.pctOfRef, null);
  assert.match(nd.text, /below 2 ppb/);
  const missing = describeResult('lead', undefined, 'fruit');
  assert.equal(missing.status, 'missing');
});

test('percentage of FDA level only when a level exists for the category', () => {
  const lead = describeResult('lead', { detected: true, valuePpb: 6.2 }, 'single_ingredient_root_vegetable');
  assert.equal(lead.ref.value, 20);
  assert.equal(lead.pctOfRef, 31);
  const cd = describeResult('cadmium', { detected: true, valuePpb: 14 }, 'single_ingredient_root_vegetable');
  assert.equal(cd.ref, null);
  assert.equal(cd.pctOfRef, null);
  assert.equal(referenceLevel('lead', 'snack_puff'), null);
  assert.equal(referenceLevel('inorganicArsenic', 'dry_infant_cereal_rice').value, 100);
});

test('latestTest picks most recent lot', () => {
  assert.equal(latestTest(findProduct(products, '000000000017')).lot, 'DA-2611-07');
  assert.equal(latestTest(findProduct(products, '000000000048')), null);
});

test('sample data stays clearly fake and complete', () => {
  for (const p of products) {
    assert.match(p.brand, /^Demo /, 'sample brands must be obviously fictional');
    assert.match(p.barcode, /^0000000000/, 'sample barcodes must not collide with real UPCs');
    for (const t of p.metalTests) for (const { key } of METALS) assert.ok(key in t.results, `${p.barcode} ${t.lot} missing ${key}`);
  }
});
