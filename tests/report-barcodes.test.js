const test=require('node:test'), assert=require('node:assert/strict');
const B=require('../inventory-barcodes.js');
const vm = require('node:vm');
const fs = require('node:fs');
test('report tables consolidate barcode columns and leave missing barcodes blank', () => {
    const source=fs.readFileSync(require.resolve('../script.js'),'utf8');
    const section=source.slice(source.indexOf('function buildTable('),source.indexOf('function rowMatchesSearch'));
    class Element {
        constructor(tag) { this.tag=tag; this.children=[]; this.attrs={}; this.classes=new Set(); this.classList={add:(name)=>this.classes.add(name)}; }
        appendChild(child) { this.children.push(child); return child; }
        setAttribute(key,value) { this.attrs[key]=value; }
        addEventListener() {}
    }
    const document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};
    const context={document,InventoryBarcodes:B,attachCopyHandler:()=>{}};
    vm.runInNewContext(section,context);
    const table=context.buildTable(['ID','SKU','Barcode #1','Barcode #2','Product name','Category','Qty'],
        [['99','123','001234','001234','A','Vapes','-1'],['98','124','—','—','B','Other','2']], [new Set([6]),new Set()],null,4);
    const head=table.children[0].children[0].children;
    const rows=table.children[1].children;
    assert.deepEqual(head.map(x=>x.textContent),['Barcode','Product name','Category','Qty','Recount']);
    assert.ok(head[2].classes.has('inventory-category-col'));
    assert.ok(rows[0].children[2].classes.has('inventory-category-col'));
    assert.equal(rows[0].children[0].children.length,1);
    assert.equal(rows[1].children[0].children.length,0);
    assert.equal(rows[0].children[0].children[0].children[1].textContent,'001234');
});
