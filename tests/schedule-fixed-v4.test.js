const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../schedule-core-v3.js'),F=require('../schedule-fixed-v4.js');
test('existing schedule and coverage migrate once into the fixed schedule',()=>{
    const s=C.initial(),key=C.weekStart('2026-12-20');
    C.recurringDay(s,'e1',0,[C.presets()[0]],key,'2026-12-20');
    C.ensureWeek(s,key);
    C.updateSlot(s,key,0,C.scheduleEntries(s,key,0)[0],'e1',
        {start:'09:00',end:'17:30'},'week','Covered','e2','2026-12-20');
    assert.equal(F.initialize(s,'2026-12-20'),true);
    const slot=s.fixedSchedule.days[0][0];
    assert.equal(slot.employeeId,'e1');
    assert.equal(slot.coverId,'e2');
    assert.equal(C.duration(slot.shift),8);
    assert.equal(C.duration(slot.coverShift),8.5);
    assert.equal(F.initialize(s,'2027-01-03'),false);
    assert.equal(F.clipboard(s),'Ders = 0\nShane = 0\nCasey = 8.5\nDennis = 0\nLeo = 0\nJeff = 0\nLogan B = 0');
});
test('cover hours can change without altering scheduled hours',()=>{
    const s=C.initial();F.initialize(s,'2026-12-20');
    const slot={id:'one',employeeId:'e1',shift:{start:'08:00',end:'16:00'},
        coverId:'e2',coverShift:{start:'10:00',end:'16:00'}};
    F.saveSlot(s,0,slot);
    assert.match(F.clipboard(s),/Casey = 6/);
    slot.coverShift.end='18:00';F.saveSlot(s,0,slot);
    assert.match(F.clipboard(s),/Casey = 8/);
    assert.equal(C.duration(s.fixedSchedule.days[0][0].shift),8);
    F.removeSlot(s,0,'one');
    assert.match(F.clipboard(s),/Casey = 0/);
});
