(function(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.InventoryBarcodes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    // Code 128 symbol widths, in modules, including the stop symbol.
    const patterns = [
        '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
        '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
        '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
        '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
        '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
        '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
        '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
        '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
        '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
        '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
        '114131','311141','411131','211412','211214','211232','2331112'
    ];
    function isBarcodeHeader(header) {
        return /^(?:barcode|bar code|upc|ean)(?:[\s#\d_-]*)$/i.test(String(header || '').trim());
    }
    function isIdentifierHeader(header) {
        return /^(?:id|item id|product id|sku|sku number|sku #)$/i.test(String(header || '').trim().replace(/\s+/g, ' '));
    }
    function clean(value) {
        const s = String(value ?? '').trim();
        return !s || /^(?:—|–|-|n\/a|null)$/i.test(s) ? '' : s;
    }
    function values(row, indexes) {
        return [...new Set(indexes.map(i => clean(row[i])).filter(Boolean))];
    }
    function encode(value) {
        const s = clean(value);
        if (!s || !/^[\x20-\x7e]+$/.test(s)) return null;
        let codes;
        if (/^\d{2,}$/.test(s)) {
            const rest = s.length % 2 ? s.slice(1) : s;
            codes = s.length % 2 ? [104, s.charCodeAt(0)-32, 99] : [105];
            for (let i=0; i<rest.length; i+=2) codes.push(Number(rest.slice(i,i+2)));
        } else {
            codes = [104, ...Array.from(s, c => c.charCodeAt(0)-32)];
        }
        const checksum = codes.reduce((sum, n, i) => sum + n * (i || 1), 0) % 103;
        codes.push(checksum, 106);
        let x=10, path='';
        for (const code of codes) {
            const widths=patterns[code];
            for (let i=0; i<widths.length; i++) {
                const w=Number(widths[i]);
                if (i%2===0) path += 'M'+x+' 0h'+w+'v40h-'+w+'z';
                x+=w;
            }
        }
        return {path, modules:x+10};
    }
    function element(value, doc) {
        const wrap=doc.createElement('div');
        wrap.className='inventory-barcode';
        const encoded=encode(value);
        if (encoded) {
            const ns='http://www.w3.org/2000/svg';
            const svg=doc.createElementNS(ns,'svg');
            svg.setAttribute('viewBox','0 0 '+encoded.modules+' 40');
            svg.setAttribute('width',(encoded.modules*0.28).toFixed(2)+'mm');
            svg.setAttribute('height','10mm');
            svg.setAttribute('preserveAspectRatio','none');
            svg.setAttribute('role','img');
            svg.setAttribute('aria-label','Barcode '+value);
            const path=doc.createElementNS(ns,'path');
            path.setAttribute('d',encoded.path);
            path.setAttribute('fill','#000');
            svg.appendChild(path);
            wrap.appendChild(svg);
        }
        const text=doc.createElement('span');
        text.textContent=value;
        wrap.appendChild(text);
        return wrap;
    }
    return {isBarcodeHeader, isIdentifierHeader, clean, values, encode, element};
});
