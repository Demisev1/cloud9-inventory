(function(root,factory){
    if(typeof module==='object' && module.exports) module.exports=factory(require('./schedule-core-v3.js'),require('./schedule-fixed-v4.js'));
    else root.ScheduleHours=factory(root.ScheduleCore,root.FixedSchedule);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,F){
    function hours(state,slot) {
        const [worker,scheduled]=F.hours(state,slot);
        const adjustment=slot.adjustment;
        if(worker && adjustment?.employeeId===worker && C.validShift(adjustment.shift))
            return [worker,C.duration(adjustment.shift)];
        return [worker,scheduled];
    }
    function clipboard(state) {
        const totals=Object.fromEntries(state.employees.map(e=>[e.id,0]));
        for(const day of state.fixedSchedule.days) for(const slot of day) {
            const [id,h]=hours(state,slot);
            if(id && Object.prototype.hasOwnProperty.call(totals,id)) totals[id]+=h;
        }
        return state.employees.filter(e=>e.active).map(e=>e.name+' = '+C.format(totals[e.id])).join('\n');
    }
    return {...F,hours,clipboard};
});
