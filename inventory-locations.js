// Lifelong Full Inventory exports store several "location: qty" pairs in one cell.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./inventory-barcodes.js'));
    } else {
        root.InventoryLocations = factory(root.InventoryBarcodes);
    }
})(globalThis, function (barcodes) {
    'use strict';

    const aliases = new Map([
        ['rangeline rd', 'tillmans'], ['rangeline', 'tillmans'],
        ['diberville', 'dville'], ["d'iberville", 'dville'],
        ['airport blvd', 'airport'], ['hillcrest rd', 'hillcrest']
    ]);

    // Exact matches only. A partial match could route a PDF to the wrong store.
    function key(name) {
        const clean = name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^cloud 9 vapes\s*-\s*/, '');
        return aliases.get(clean) || clean;
    }

    function parse(rows, structure) {
        const [header, ...data] = rows;
        const [qty] = structure.qtyColumns;
        if (qty === undefined || !data.some(row => row[qty]?.includes(':'))) return null;
        const product = structure.keepIndexes[structure.productNameIndex];
        if (structure.qtyColumns.length !== 1 || product === undefined) {
            throw new Error('Choose a Full Inventory CSV with one Qty column and a product name.');
        }

        const codes = header.map((name, i) => barcodes.isBarcodeHeader(name) ? i : -1).filter(i => i >= 0);
        const sources = new Map();
        const items = [];
        data.forEach((row, index) => {
            if (row.every(cell => !cell.trim())) return;
            const invalid = () => new Error('Check the product and store quantities on CSV row ' + (index + 2) + '.');
            if (row.length !== header.length || !row[product].trim()) throw invalid();
            const amounts = new Map();
            const rest = row[qty].trim().replace(/([^:]+):\s*(-?\d+(?:\.\d+)?)(?=\s|$)/g, (_, label, value) => {
                const name = label.trim().replace(/\s+/g, ' ');
                const id = key(name);
                if (!id || amounts.has(id) || !Number.isFinite(Number(value))) throw invalid();
                if (sources.has(id) && sources.get(id).toLowerCase() !== name.toLowerCase()) {
                    throw new Error('Two location names map to the same store. Check CSV row ' + (index + 2) + '.');
                }
                sources.set(id, name);
                amounts.set(id, value);
                return '';
            });
            if (rest.trim()) throw invalid();
            const name = row[product];
            const labels = barcodes.values(row, codes);
            items.push({
                row, name, labels, amounts,
                search: [name, ...labels].join('\n').toLowerCase(),
                negative: [...amounts.values()].some(value => Number(value) < 0)
            });
        });

        function locations(stores) {
            const result = [];
            for (const [id, source] of sources) {
                const matches = stores.filter(store => key(store) === id);
                if (matches.length > 1) throw new Error('Check duplicate store shortcuts for ' + source + '.');
                const store = matches[0];
                const negativeCount = items.filter(item => Number(item.amounts.get(id)) < 0).length;
                result.push({ id, source, store, label: store || source, negativeCount });
            }
            return result.sort((a, b) => (a.store ? stores.indexOf(a.store) : stores.length)
                - (b.store ? stores.indexOf(b.store) : stores.length));
        }

        function forStore(id, negativesOnly = false) {
            if (!sources.has(id)) throw new Error('Choose a location from this file.');
            const result = [header];
            for (const item of items) {
                const value = item.amounts.get(id) ?? '';
                if (negativesOnly && !(Number(value) < 0)) continue;
                const row = item.row.slice();
                row[qty] = value;
                result.push(row);
            }
            return result;
        }

        function search(term, negativesOnly) {
            const query = term.trim().toLowerCase();
            return items.filter(item => (!negativesOnly || item.negative) && item.search.includes(query));
        }

        return { locations, forStore, search, count: items.length };
    }

    function csv(report, rows) {
        const codes = report.headers.map((name, i) => barcodes.isBarcodeHeader(name) ? i : -1).filter(i => i >= 0);
        const header = ['Product name', 'Qty', ...codes.map(i => report.headers[i].trim().replace(/\s+/g, ' '))];
        const quote = value => '"' + String(value).replace(/"/g, '""') + '"';
        const lines = [header, ...rows.map(row => [
            row[report.productNameIndex], row[report.quantityIndex], ...codes.map(i => barcodes.clean(row[i]))
        ])];
        return lines.map(line => line.map(quote).join(',')).join('\r\n') + '\r\n';
    }

    function deliveryPlan(locations, stores, hooks) {
        const webhookId = store => /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/(\d+)\/[\w-]+(?:\?[^#\s]*)?$/i
            .exec(hooks[store] || '')?.[1];
        return locations.map(location => {
            const { store, negativeCount } = location;
            const id = store && webhookId(store);
            let skip = '';
            if (!negativeCount) skip = 'No negatives';
            else if (!store) skip = 'No matching shortcut';
            else if (!id) skip = 'Check webhook';
            else if (stores.some(other => other !== store && webhookId(other) === id)) skip = 'Shared webhook';
            return { ...location, skip, url: skip ? null : hooks[store] };
        });
    }

    return { parse, csv, deliveryPlan };
});
