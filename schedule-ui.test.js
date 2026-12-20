const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const C=require('./schedule-core.js');
const script=fs.readFileSync(__dirname+'/weekly-schedule.js','utf8');
function mount(storage={}) {
    const elements={};
    function element(id) {
        let html='';
        return {id,value:'',textContent:'',hidden:false,
            get innerHTML(){return html;},
            set innerHTML(v){
                html=v;
                for(const m of v.matchAll(/<(input|select|button|textarea|div|p|label)\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
                    const el=elements[m[2]]=element(m[2]);
                    el.value=m[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
                    if(m[1]==='select') {
                        const options=v.slice(m.index+m[0].length).split('</select>')[0];
                        const opts=[...options.matchAll(/<option\b([^>]*)>/g)];
                        el.value=(opts.find(o=>/\bselected\b/.test(o[1])) || opts[0])?.[1].match(/value="([^"]*)"/)?.[1] || '';
                    }
                }
            },
            showModal(){this.open=true;},close(){this.open=false;},focus(){},select(){}};
    }
    for(const id of ['grid','weekLabel','status','dialogContent','editor','closeDialog','prev','next','current','copyHours','manage'])
        elements[id]=element(id);
    const document={getElementById:id=>elements[id],body:{classList:{toggle(){}}}};
    let copied='';
    const ctx={ScheduleCore:C,document,Date,Math,console,
        localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v},
        navigator:{clipboard:{writeText:async t=>{copied=t;}}}};
    vm.runInNewContext(script,ctx);
    return {elements,storage,copied:()=>copied};
}
test('schedule controls save, cover, copy and restore',async()=>{
    const app=mount(), e=app.elements;
    assert.match(e.grid.innerHTML,/Sunday/);
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',slot:'0'}})}});
    e.owner.value='e1'; e.saveSlot.onclick();
    assert.match(e.grid.innerHTML,/Shane/);
    e.grid.onclick({target:{closest:()=>({dataset:{day:'0',slot:'0',entry:'0'}})}});
    e.scope.value='week';e.action.value='Covered';e.cover.value='e2';
    e.start.value='09:00';e.end.value='17:30';e.saveSlot.onclick();
    assert.match(e.grid.innerHTML,/Covering Shane/);
    await e.copyHours.onclick();
    assert.equal(app.copied(),'Ders = 0\nShane = 0\nCasey = 8.5\nDennis = 0\nLeo = 0\nJeff = 0\nLogan B = 0');
    const restored=mount(app.storage);
    assert.match(restored.elements.grid.innerHTML,/Covering Shane/);
    restored.elements.next.onclick();
    assert.match(restored.elements.grid.innerHTML,/Shane/);
    assert.doesNotMatch(restored.elements.grid.innerHTML,/Covering Shane/);
});
