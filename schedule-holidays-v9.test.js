const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./schedule-core-v3.js'),F=require('./schedule-fixed-v4.js'),H=require('./schedule-holidays-v9.js');
test('holiday hours copy as separate named additions',()=>{
    const s=C.initial();F.initialize(s,'2026-12-20');
    F.saveSlot(s,0,{id:'a',employeeId:'e3',shift:{start:'08:00',end:'16:00'}});
    H.saveHoliday(s,'Thanksgiving',{include:true,multiplier:'',employees:{e3:{hours:8},e4:{hours:14}}});
    H.saveHoliday(s,'Christmas',{include:false,multiplier:'',employees:{e3:{hours:8}}});
    assert.equal(H.clipboard(s),'Ders = 0\nShane = 0\nCasey = 0\nDennis = 8 + 8 Thanksgiving\nLeo = 0 + 14 Thanksgiving\nJeff = 0\nLogan B = 0');
    s.holidays.Christmas.include=true;
    assert.match(H.clipboard(s),/Dennis = 8 \+ 8 Thanksgiving \+ 8 Christmas/);
});
test('holiday pay is optional and uses the entered multiplier',()=>{
    assert.equal(H.holidayPay(8,'20','1.5'),240);
    assert.equal(H.holidayPay(8,'20',''),null);
    assert.equal(H.holidayPay(8,'','1.5'),null);
});
