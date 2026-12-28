const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../inventory-barcodes.js');

test('recognizes ten Acadia barcode fields without confusing SKU or quantity', () => {
    for (let i=1;i<=10;i++) assert.equal(B.isBarcodeHeader('Barcode\u00a0#'+i), true);
    for (const h of ['SKU','Qty','Product name','Barcode description']) assert.equal(B.isBarcodeHeader(h), false);
});
test('collects unique barcodes, preserving leading zeros and leaving missing values blank', () => {
    assert.deepEqual(B.values(['—','001234','001234',' 98765 ','-'], [0,1,2,3,4]), ['001234','98765']);
    assert.deepEqual(B.values(['—','','N/A'], [0,1,2]), []);
});
test('encodes numeric and alphanumeric Code 128 with quiet zones', () => {
    assert.equal(B.encode('123456').modules, 88);
    assert.equal(B.encode('00123456').modules, 99);
    assert.ok(B.encode('AB-123').path.startsWith('M10 0'));
    assert.ok(B.encode('12345'));
    assert.equal(B.encode('—'), null);
    assert.equal(B.encode('é'), null);
});
