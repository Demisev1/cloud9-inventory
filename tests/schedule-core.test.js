const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../schedule-core-v3.js');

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
test('week runs Sunday through Saturday', () => {
    assert.equal(C.weekStart('2026-12-20'),'2026-12-20');
    assert.equal(C.weekStart('2026-12-26'),'2026-12-20');
    assert.equal(C.weekStart('2026-12-27'),'2026-12-27');
});
test('recurring edits update existing and new weeks without changing callouts', () => {
    const s=C.initial(), current=C.ensureWeek(s,'2026-12-16'), next=C.ensureWeek(s,'2026-12-23');
    const past=C.ensureWeek(s,'2026-12-09');
    current.rows.e0[0].actual={hours:0,reason:'Called Out'};
    C.recurringDay(s,'e0',0,[C.presets()[0]],'2026-12-16','2026-12-20');
    assert.equal(C.planned(next.rows.e0[0]),8);
    assert.equal(C.actual(current.rows.e0[0]),0);
    assert.equal(C.planned(past.rows.e0[0]),0);
    assert.equal(C.planned(C.ensureWeek(s,'2026-12-30').rows.e0[0]),8);
});
test('old Sunday weeks migrate actual adjustments to the correct date', () => {
    const s=C.initial(); s.version=1;
    const w=C.ensureWeek(s,'2026-12-20');
    w.rows.e0[0].shifts=[C.presets()[0]];
    w.rows.e0[0].actual={hours:0,reason:'Called Out'};
    const m=C.migrate(s,'2026-12-20');
    assert.equal(m.version,3);
    assert.equal(C.actual(m.weeks['2026-12-20'].rows.e0[0]),0);
    assert.equal(C.planned(C.ensureWeek(m,'2026-12-27').rows.e0[0]),8);
});
test('removing an employee preserves history and stops future shifts', () => {
    const s=C.initial(), w=C.ensureWeek(s,'2026-12-20');
    C.recurringDay(s,'e0',0,[C.presets()[0]],'2026-12-20','2026-12-20');
    C.recurringDay(s,'e0',5,[C.presets()[0]],'2026-12-20','2026-12-20');
    C.ensureWeek(s,'2026-12-27');
    C.deactivate(s,'e0','2026-12-23');
    assert.equal(s.employees[0].active,false);
    assert.equal(C.planned(w.rows.e0[0]),8);
    assert.equal(C.planned(w.rows.e0[5]),0);
    assert.equal(s.weeks['2026-12-27'].rows.e0,undefined);
    assert.equal(C.ensureWeek(s,'2026-12-30').rows.e0,undefined);
});
test('weekend shift menu includes both overnight options', () => {
    for(const date of ['2027-01-01','2027-01-02']) {
        const choices=C.availablePresets(C.presets(),date);
        assert.ok(choices.some(p=>p.start==='22:00' && p.end==='09:00' && p.endOffset===1));
        assert.ok(choices.some(p=>p.start==='00:00' && p.end==='09:00' && p.startOffset===1));
    }
});
test('overnight and evening options are available every day in saved schedules', () => {
    const s=C.initial();
    C.ensureShiftOptions(s);
    for(let i=0;i<7;i++) {
        const choices=C.availablePresets(s.presets,C.addDays('2026-12-16',i));
        for(const id of ['overnight','midnight','weekend-evening','weekend-overnight'])
            assert.ok(choices.some(p=>p.id===id),id);
    }
    const midnight=s.presets.find(p=>p.id==='midnight');
    assert.equal(C.duration(midnight),9);
    s.presets=s.presets.filter(p=>p.id!=='midnight');
    C.ensureShiftOptions(s);
    assert.ok(!s.presets.some(p=>p.id==='midnight'));
});
test('callouts and coverage affect only the selected week', () => {
    const s=C.initial(), key='2026-12-16', next='2026-12-23';
    C.recurringDay(s,'e0',0,[C.presets()[0]],key,'2026-12-20');
    C.ensureWeek(s,key);
    C.weeklyChange(s,key,'e0',0,{shifts:[],reason:'Covered',coverId:'e1'});
    assert.equal(C.effectiveShift(s,key,'e0',0).shifts.length,0);
    assert.equal(C.duration(C.effectiveShift(s,key,'e1',0).shifts[0]),8);
    assert.equal(C.effectiveShift(s,next,'e0',0).shifts.length,1);
    C.weeklyChange(s,key,'e0',0,null);
    assert.equal(C.effectiveShift(s,key,'e0',0).shifts.length,1);
});
test('Wednesday-based saves migrate shifts and exceptions by calendar day', () => {
    const s=C.initial(); s.version=2;
    s.template.e0=Array.from({length:7},()=>[]);
    s.template.e0[4]=[C.presets()[0]];
    s.weeks['2026-12-16']={rows:{e0:Array.from({length:7},()=>({shifts:[]}))}};
    s.weeks['2026-12-16'].rows.e0[4].shifts=[C.presets()[0]];
    s.exceptions={'2026-12-16':{e0:{4:{shifts:[],reason:'Called out'}}}};
    const m=C.migrate(s,'2026-12-20');
    assert.equal(C.duration(m.template.e0[0][0]),8);
    assert.equal(m.exceptions['2026-12-20'].e0[0].reason,'Called out');
    assert.equal(C.effectiveShift(m,'2026-12-20','e0',0).shifts.length,0);
});
test('shift edits, coverage and clipboard use the selected week', () => {
    const s=C.initial(), key='2026-12-20', shift=C.presets()[0];
    C.updateSlot(s,key,0,null,'e1',shift,'regular','Scheduled','',key);
    let entry=C.scheduleEntries(s,key,0)[0];
    assert.equal(C.shiftSlot(entry.shift),0);
    C.updateSlot(s,key,0,entry,'e1',{start:'09:00',end:'17:30'},'week','Covered','e2',key);
    assert.equal(C.hoursClipboard(s,key),'Ders = 0\nShane = 0\nCasey = 8.5\nDennis = 0\nLeo = 0\nJeff = 0\nLogan B = 0');
    assert.match(C.hoursClipboard(s,'2026-12-27'),/Shane = 8/);
    entry=C.scheduleEntries(s,key,0).find(e=>e.kind==='cover');
    C.updateSlot(s,key,0,entry,'e1',null,'week','Scheduled','',key);
    assert.equal(C.effectiveShift(s,key,'e2',0).shifts.length,0);
});
