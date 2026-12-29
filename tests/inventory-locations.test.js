const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Locations = require('../inventory-locations.js');

const app = { document: { addEventListener() {} }, window: {}, navigator: {} };
vm.runInNewContext(fs.readFileSync(require.resolve('../script.js'), 'utf8'), app);
const header = ['ID', 'Product name', 'Price', 'Category', 'Qty',
    ...Array.from({ length: 10 }, (_, i) => 'Barcode\u00a0#' + (i + 1))];
function row(name, qty) {
    return ['1', name, '$5', 'Drinks', qty, '00123', ...Array(8).fill('—'), '00099'];
}
function parse(...data) {
    return Locations.parse([header, ...data], app.getReportStructure(header));
}
const sample = parse(
    row('Soda, "red"', 'Cloud 9 Vapes - Hillcrest Rd: -3    Other: 1'),
    row('Tea', 'Other: -2.5   Cloud 9 Vapes - Hillcrest Rd: 0'),
    row('Juice', 'Other: 100'),
    row('Water', '')
);

test('standard numeric store files stay on the existing path', () => {
    assert.equal(parse(row('Tea', '-2'), row('Soda', '')), null);
});
test('store aliases are exact and do not use position or partial matches', () => {
    const data = parse(row('Tea', 'Cloud 9 Vapes - Airport Blvd: 0   Rangeline Rd: -1  Diberville: 2  Airport North: -5'));
    const shops = data.locations(['Tillmans', 'Airport', 'Dville']);
    assert.deepEqual(shops.map(s => s.store), ['Tillmans', 'Airport', 'Dville', undefined]);
    assert.equal(shops[0].negativeCount, 1);
    assert.throws(() => data.locations(['Tillmans', 'Rangeline Rd']), /duplicate/);
});
test('single-store projection preserves zero, missing and decimal quantities', () => {
    const hill = sample.forStore('hillcrest');
    assert.deepEqual(hill.slice(1).map(r => r[4]), ['-3', '0', '', '']);
    const report = app.findAllRowsByCategory(hill);
    assert.equal(report.negativeRows.length, 4);
    const negatives = app.findNegativeRowsFilteringColumns(sample.forStore('other', true));
    assert.equal(negatives.negativeRowCount, 1);
    assert.equal(negatives.negativeRows[0][negatives.quantityIndex], '-2.5');
    assert.equal(negatives.negativeRows[0][negatives.productNameIndex], 'Tea');
    assert.equal(sample.forStore('hillcrest')[1][4], '-3');
});
test('search includes every matching product and CSV keeps all barcode positions', () => {
    assert.equal(sample.search('00099', false).length, 4);
    assert.equal(sample.search('00099', true).length, 2);
    assert.equal(sample.search('tEa', false).length, 1);
    const report = app.findNegativeRowsFilteringColumns(sample.forStore('hillcrest'));
    const csv = app.parseCSV(Locations.csv(report, report.negativeRows));
    assert.equal(csv[0].length, 12);
    assert.equal(csv[0][11], 'Barcode #10');
    assert.deepEqual([...csv[1]], ['Soda, "red"', '-3', '00123', ...Array(8).fill(''), '00099']);
});
test('ambiguous, malformed or mixed quantities stop the import', () => {
    assert.throws(() => parse(row('A', 'Shop: 1 Shop: -1')));
    assert.throws(() => parse(row('A', 'Shop: ?')));
    assert.throws(() => parse(row('A', 'Shop: 0'), row('B', '99')));
    assert.throws(() => parse(row('A', 'Dville: 2'), row('B', 'Diberville: 1')));
    assert.throws(() => sample.forStore('not-a-store'));
});
test('bulk delivery skips unknown stores, no negatives, absent and shared webhooks', () => {
    const stores = ['Hillcrest', 'Other', 'Third'];
    const hooks = { Hillcrest: 'https://discord.com/api/webhooks/100/mock' };
    const entries = sample.locations(stores);
    let plan = Locations.deliveryPlan(entries, stores, hooks);
    assert.equal(plan[0].url, hooks.Hillcrest);
    assert.equal(plan[1].url, null);
    hooks.Third = hooks.Hillcrest + '?wait=true';
    plan = Locations.deliveryPlan(entries, stores, hooks);
    assert.equal(plan[0].url, null);
    assert.equal(plan[0].skip, 'Shared webhook');
    const extra = parse(row('A', 'Hillcrest: 0  Unknown: -2')).locations(stores);
    assert.deepEqual(Locations.deliveryPlan(extra, stores, hooks).map(x => x.skip),
        ['No negatives', 'No matching shortcut']);
});
