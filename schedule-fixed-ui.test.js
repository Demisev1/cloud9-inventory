const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const C=require('./schedule-core-v3.js'),F=require('./schedule-fixed-v4.js'),H=require('./schedule-holidays-v9.js');
const script=fs.readFileSync(__dirname+'/fixed-schedule-v9-ui.js','utf8');
function mount(storage={}) {
    const elements={};
    function element() {
        let html='';
        return {value:'',textContent:'',hidden:false,checked:false,
            get innerHTML(){return html;},
            set innerHTML(v){
                html=v;
                for(const m of v.matchAll(/<(input|select|button|textarea|div|p|label|td)\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
                    const el=elements[m[2]]=element();
                    el.value=m[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
                    el.checked=/\bchecked\b/.test(m[0]);
                    if(m[1]==='select') {
                        const opts=[...v.slice(m.index+m[0].length).split('</select>')[0].matchAll(/<option\b([^>]*)>/g)];
                        el.value=(opts.find(o=>/\bselected\b/.test(o[1])) || opts[0])?.[1].match(/value="([^"]*)"/)?.[1] || '';
                    }
                }
            },showModal(){this.open=true;},close(){this.open=false;},focus(){},select(){},setSelectionRange(){}};
    }
    for(const id of ['grid','status','dialogContent','editor','closeDialog','copyHours','holidayHours','manage']) elements[id]=element();
    let copied='';
    const document={getElementById:id=>elements[id],body:{classList:{toggle(){}}}};
    vm.runInNewContext(script,{ScheduleCore:C,ScheduleHolidays:H,document,Date,Math,
        localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v},
        navigator:{clipboard:{writeText:async t=>{copied=t;}}}});
    return {elements,storage,copied:()=>copied};
}
test('assign coverage and change covering hours on a saved fixed schedule',async()=>{
    const app=mount(),e=app.elements;
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',slot:'0'}})}});
    e.employee.value='e1';e.saveSlot.onclick();
    const saved=JSON.parse(app.storage.syncventoryWeeklyScheduleV1);
    const id=saved.fixedSchedule.days[0][0].id;
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',id}})}});
    e.coverEmployee.value='e2';e.coverEmployee.onchange();
    e.coverStart.value='09:00';e.coverEnd.value='17:30';e.coverEnd.oninput();
    assert.match(e.hoursPreview.textContent,/Casey.*8.5 h/);
    e.saveSlot.onclick();
    assert.match(e.grid.innerHTML,/Covered by Casey/);
    await e.copyHours.onclick();
    assert.match(app.copied(),/Shane = 0\nCasey = 8.5/);
    assert.match(mount(app.storage).elements.grid.innerHTML,/Covered by Casey/);
});
test('coverage can be assigned from every employee card',()=>{
    const state=C.initial();F.initialize(state,'2026-12-20');
    state.employees.forEach((e,i)=>F.saveSlot(state,0,{
        id:'slot'+i,employeeId:e.id,shift:{start:'08:00',end:'16:00'},coverId:'',coverShift:null
    }));
    const app=mount({syncventoryWeeklyScheduleV1:JSON.stringify(state)}),e=app.elements;
    state.employees.forEach((person,i)=>{
        e.grid.onclick({target:{closest:()=>({dataset:{day:'0',id:'slot'+i}})}});
        assert.match(e.dialogContent.innerHTML,new RegExp(person.name));
        e.coverEmployee.value=state.employees[(i+1)%state.employees.length].id;
        e.coverEmployee.onchange();e.saveSlot.onclick();
    });
    const saved=JSON.parse(app.storage.syncventoryWeeklyScheduleV1);
    saved.fixedSchedule.days[0].forEach((slot,i)=>{
        assert.equal(slot.coverId,state.employees[(i+1)%state.employees.length].id);
    });
});
test('late adjustment is visible and copied for the selected worker',async()=>{
    const app=mount(),e=app.elements;
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',slot:'0'}})}});
    e.employee.value='e1';e.saveSlot.onclick();
    const id=JSON.parse(app.storage.syncventoryWeeklyScheduleV1).fixedSchedule.days[0][0].id;
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',id}})}});
    e.adjustHours.checked=true;e.adjustHours.onchange();
    e.adjustStart.value='09:00';e.adjustStart.oninput();
    assert.match(e.hoursPreview.textContent,/7.5 h/);
    e.saveSlot.onclick();
    assert.match(e.grid.innerHTML,/adjustment-note/);
    await e.copyHours.onclick();
    assert.match(app.copied(),/Shane = 7.5/);
});
test('holiday editor saves separate holidays and copies the selected hours',async()=>{
    const app=mount(),e=app.elements;
    e.holidayHours.onclick();
    e.holidayHours3.value='8';e.holidayHours4.value='14';
    e.holidayName.value='Christmas';e.holidayName.onchange();
    e.holidayHours0.value='8';e.holidayInclude.checked=false;
    e.saveHoliday.onclick();
    await e.copyHours.onclick();
    assert.match(app.copied(),/Dennis = 0 \+ 8 Thanksgiving\nLeo = 0 \+ 14 Thanksgiving/);
    assert.match(app.copied(),/^Ders = 0\n/);
    assert.doesNotMatch(app.copied(),/Christmas/);
});
