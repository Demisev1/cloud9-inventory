(function(root,factory){
    if(typeof module==='object' && module.exports) module.exports=factory(require('./schedule-core-v3.js'));
    else root.FixedSchedule=factory(root.ScheduleCore);
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
    function initialize(state,today) {
        if(state.fixedSchedule && Array.isArray(state.fixedSchedule.days) && state.fixedSchedule.days.length===7)
            return false;
        const key=C.weekStart(today);
        const days=Array.from({length:7},(_,i)=>C.scheduleEntries(state,key,i)
            .filter(e=>state.employees.some(p=>p.id===e.source && p.active)).map((e,n)=>({
            id:'day'+i+'-'+n, employeeId:e.source,
            shift:C.clone(e.originalShift || (e.kind==='cover' &&
                (state.exceptions?.[key]?.[e.source]?.[i]?.coverAssignments?.[e.index]?.originalShift ||
                 state.weeks[key].rows[e.source]?.[i]?.shifts?.[e.index])) || e.shift),
            calledOut:e.kind==='absence',
            coverId:e.kind==='cover'?e.assigned:'',
            coverShift:e.kind==='cover'?C.clone(e.shift):null
        })));
        state.fixedSchedule={days};
        return true;
    }
    function saveSlot(state,day,slot) {
        const list=state.fixedSchedule.days[day];
        const index=list.findIndex(s=>s.id===slot.id);
        if(index<0) list.push(C.clone(slot)); else list[index]=C.clone(slot);
    }
    function removeSlot(state,day,id) {
        state.fixedSchedule.days[day]=state.fixedSchedule.days[day].filter(s=>s.id!==id);
    }
    function hours(state,slot) {
        if(slot.coverId && slot.coverShift) return [slot.coverId,C.duration(slot.coverShift)];
        if(slot.calledOut) return ['',0];
        return [slot.employeeId,C.duration(slot.shift)];
    }
    function clipboard(state) {
        const totals=Object.fromEntries(state.employees.map(e=>[e.id,0]));
        for(const day of state.fixedSchedule.days) for(const slot of day) {
            const [id,h]=hours(state,slot);
            if(id && Object.prototype.hasOwnProperty.call(totals,id)) totals[id]+=h;
        }
        return state.employees.filter(e=>e.active).map(e=>e.name+' = '+C.format(totals[e.id])).join('\n');
    }
    function prune(state) {
        const active=new Set(state.employees.filter(e=>e.active).map(e=>e.id));
        state.fixedSchedule.days=state.fixedSchedule.days.map(day=>day.flatMap(slot=>{
            if(!active.has(slot.employeeId)) {
                if(slot.coverId && active.has(slot.coverId) && slot.coverShift)
                    return [{...slot,employeeId:slot.coverId,shift:slot.coverShift,coverId:'',coverShift:null,calledOut:false}];
                return [];
            }
            if(slot.coverId && !active.has(slot.coverId))
                return [{...slot,coverId:'',coverShift:null,calledOut:true}];
            return [slot];
        }));
    }
    return {initialize,saveSlot,removeSlot,hours,clipboard,prune};
});
