const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./schedule-core.js');

test('all eight presets have the requested durations and dates', () => {
    const p=C.presets();
    assert.deepEqual(p.map(C.duration),[8,8,8,11,8,8,8,9]);
    assert.ok(p.every(C.validShift));
    assert.deepEqual(C.interval(p[7]),[1440,1980]);
    assert.equal(C.addDays('2026-12-20',7),'2026-12-27');
    assert.equal(C.sunday('2026-12-26'),'2026-12-20');
});
test('weekly edits and actual overrides never alter the template', () => {
    const s=C.initial(), w=C.ensureWeek(s,'2026-12-20');
    w.rows.e0[0].shifts=[C.presets()[0]];
    s.template=C.plannedRows(w);
    const next=C.ensureWeek(s,'2026-12-27');
    w.rows.e0[0].shifts=[];
    next.rows.e0[0].actual={hours:0,reason:'Called Out'};
    const restored=JSON.parse(JSON.stringify(s));
    assert.equal(C.actual(restored.weeks['2026-12-27'].rows.e0[0]),0);
    assert.equal(C.planned(restored.weeks['2026-12-27'].rows.e0[0]),8);
    assert.equal(C.duration(restored.template.e0[0][0]),8);
    assert.equal(C.planned(w.rows.e0[0]),0);
});
test('clipboard includes ordered zero and fractional values', () => {
    const s=C.initial(), w=C.ensureWeek(s,'2026-12-20');
    w.rows.e1[0].shifts=[{hours:38.25}];
    w.rows.e1[0].actual={hours:40.5};
    assert.equal(C.clipboard(s.employees,w,'scheduled'),'Ders = 0\nShane = 38.25\nCasey = 0\nDennis = 0\nLeo = 0\nJeff = 0\nLogan B = 0');
    assert.equal(C.clipboard(s.employees,w,'actual'),'Ders = 0\nShane = 40.5\nCasey = 0\nDennis = 0\nLeo = 0\nJeff = 0\nLogan B = 0');
});
test('coverage detects overlap and previous Saturday carryover', () => {
    const s=C.initial(), prev=C.ensureWeek(s,'2026-12-13'), w=C.ensureWeek(s,'2026-12-20');
    prev.rows.e0[6].shifts=[C.presets()[7]];
    w.rows.e0[0].shifts=[C.presets()[0],C.presets()[1]];
    const c=C.coverage(w,prev);
    assert.deepEqual(c.overlaps,['e0']);
    assert.equal(c.gaps[0][0],1200);
});
