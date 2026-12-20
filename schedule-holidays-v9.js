(function(root,factory){
    if(typeof module==='object' && module.exports)
        module.exports=factory(require('./schedule-core-v3.js'),require('./schedule-hours-v8.js'));
    else root.ScheduleHolidays=factory(root.ScheduleCore,root.ScheduleHours);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,H){
    const names=['Thanksgiving','Christmas'];
    function get(state,name) {
        const saved=state.holidays?.[name];
        return C.clone(saved || {include:true,multiplier:'',employees:{}});
    }
    function save(state,name,data) {
        if(!names.includes(name)) throw Error('Unknown holiday');
        if(!state.holidays) state.holidays={};
        state.holidays[name]=C.clone(data);
    }
    function pay(hours,rate,multiplier) {
        if(rate==='' || multiplier==='' || rate==null || multiplier==null) return null;
        const r=Number(rate),m=Number(multiplier);
        return Number.isFinite(r) && r>=0 && Number.isFinite(m) && m>0 ? hours*r*m : null;
    }
    function clipboard(state) {
        const totals=Object.fromEntries(state.employees.map(e=>[e.id,0]));
        for(const day of state.fixedSchedule.days) for(const slot of day) {
            const [id,h]=H.hours(state,slot);
            if(id && Object.prototype.hasOwnProperty.call(totals,id)) totals[id]+=h;
        }
        return state.employees.filter(e=>e.active).map(e=>{
            let line=e.name+' = '+C.format(totals[e.id]);
            for(const name of names) {
                const holiday=state.holidays?.[name], h=Number(holiday?.employees?.[e.id]?.hours || 0);
                if(holiday?.include && Number.isFinite(h) && h>0) line+=' + '+C.format(h)+' '+name;
            }
            return line;
        }).join('\n');
    }
    return {...H,names,getHoliday:get,saveHoliday:save,holidayPay:pay,clipboard};
});
