const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../schedule-core-v3.js'),F=require('../schedule-fixed-v4.js'),H=require('../schedule-hours-v8.js');
test('late arrivals change copied hours without changing the scheduled shift',()=>{
    const s=C.initial();F.initialize(s,'2026-12-20');
    F.saveSlot(s,0,{id:'a',employeeId:'e1',shift:{start:'08:00',end:'16:00'},
        adjustment:{employeeId:'e1',reason:'Late arrival',shift:{start:'09:00',end:'16:00'}}});
    assert.match(H.clipboard(s),/Shane = 7/);
    assert.equal(C.duration(s.fixedSchedule.days[0][0].shift),8);
});
test('coverage and its adjustment are counted only for the covering employee',()=>{
    const s=C.initial();F.initialize(s,'2026-12-20');
    const slot={id:'a',employeeId:'e1',shift:{start:'08:00',end:'16:00'},
        coverId:'e2',coverShift:{start:'08:00',end:'16:00'},
        adjustment:{employeeId:'e2',reason:'Late arrival',shift:{start:'09:30',end:'16:00'}}};
    F.saveSlot(s,0,slot);
    assert.match(H.clipboard(s),/Shane = 0\nCasey = 6.5/);
    slot.coverId='e3';
    F.saveSlot(s,0,slot);
    assert.match(H.clipboard(s),/Dennis = 8/);
});
