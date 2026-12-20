(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.ScheduleCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';
    const names = ['Ders', 'Shane', 'Casey', 'Dennis', 'Leo', 'Jeff', 'Logan B'];
    const clone = value => JSON.parse(JSON.stringify(value));
    function dateKey(date) {
        return date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
    }
    function dateFrom(key) { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d,12); }
    function addDays(key, n) { const d = dateFrom(key); d.setDate(d.getDate()+n); return dateKey(d); }
    function sunday(key) { return addDays(key, -dateFrom(key).getDay()); }
    function weekStart(key) { return sunday(key); }
    function presets() {
        return [
            ['morning','Morning','08:00','16:00',0,'weekday'],
            ['midday','Midday','12:00','20:00',0,'weekday'],
            ['evening','Evening','14:00','22:00',0,'weekday'],
            ['overnight','Overnight','22:00','09:00',1,'weekday'],
            ['weekend-morning','Morning','08:00','16:00',0,'weekend'],
            ['weekend-midday','Midday','12:00','20:00',0,'weekend'],
            ['weekend-evening','Evening','16:00','00:00',1,'weekend'],
            ['weekend-overnight','Overnight','00:00','09:00',1,'weekend']
        ].map(([id,name,start,end,offset,group]) => ({id,name,start,end,startOffset:group==='weekend' && id==='weekend-overnight'?1:0,endOffset:offset,group}));
    }
    function availablePresets(presets, date) {
        const weekend=[5,6].includes(dateFrom(date).getDay());
        return presets.filter(p=>p.group==='any' || p.group===(weekend?'weekend':'weekday') ||
            ['overnight','weekend-overnight','weekend-evening','midnight'].includes(p.id));
    }
    function ensureShiftOptions(state) {
        if(state.extraShiftOptionsAdded) return;
        const defaults=[
            ...presets().filter(p=>['overnight','weekend-overnight','weekend-evening'].includes(p.id)),
            {id:'midnight',name:'Midnight',start:'00:00',end:'09:00',startOffset:0,endOffset:0,group:'any'}
        ];
        for(const p of defaults) if(!state.presets.some(existing=>existing.id===p.id)) state.presets.push(p);
        state.extraShiftOptionsAdded=true;
    }
    function initial() {
        return {version:3, employees:names.map((name,i)=>({id:'e'+i,name,active:true})), presets:presets(), template:{}, weeks:{}};
    }
    function minutes(time) {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return NaN;
        const [h,m] = time.split(':').map(Number); return h*60+m;
    }
    function interval(s) { return [Number(s.startOffset || 0)*1440+minutes(s.start), Number(s.endOffset || 0)*1440+minutes(s.end)]; }
    function validShift(s) { const [a,b]=interval(s); return Number.isFinite(a) && Number.isFinite(b) && a>=0 && b>a && b<=2880; }
    function duration(s) { if (Number.isFinite(s.hours) && s.hours>=0) return s.hours; const [a,b]=interval(s); return validShift(s)?(b-a)/60:0; }
    function planned(day) { return (day?.shifts || []).reduce((n,s)=>n+duration(s),0); }
    function actual(day) { return day?.actual ? day.actual.hours : planned(day); }
    function makeWeek(state) {
        const rows = {};
        for (const e of state.employees.filter(e=>e.active)) {
            rows[e.id] = Array.from({length:7},(_,i)=>({shifts:clone(state.template[e.id]?.[i] || [])}));
        }
        return {rows};
    }
    function ensureWeek(state,key) {
        if (!state.weeks[key]) state.weeks[key]=makeWeek(state);
        return state.weeks[key];
    }
    function plannedRows(week) {
        return Object.fromEntries(Object.entries(week.rows).map(([id,days])=>[id,days.map(d=>clone(d.shifts || []))]));
    }
    function fromPlan(plan) {
        return {rows:Object.fromEntries(Object.entries(plan).map(([id,days])=>[id,Array.from({length:7},(_,i)=>({shifts:clone(days[i] || [])}))]))};
    }
    function applyRecurring(state, plan, selected, today) {
        const active=new Set(state.employees.filter(e=>e.active).map(e=>e.id));
        plan=Object.fromEntries(Object.entries(plan).filter(([id])=>active.has(id)));
        state.template=clone(plan);
        const current=weekStart(today);
        for(const [key,w] of Object.entries(state.weeks)) {
            if(key<current && key!==selected) continue;
            for(const id of new Set([...Object.keys(w.rows),...Object.keys(plan)])) {
                if(!active.has(id)) continue;
                const days=w.rows[id] || Array.from({length:7},()=>({shifts:[]}));
                days.forEach((d,i)=>{d.shifts=clone(plan[id]?.[i] || []);});
                w.rows[id]=days;
            }
        }
    }
    function recurringDay(state,id,index,shifts,selected,today) {
        if(!state.template[id]) state.template[id]=Array.from({length:7},()=>[]);
        state.template[id][index]=clone(shifts);
        for(const [key,w] of Object.entries(state.weeks)) {
            if(key<weekStart(today) && key!==selected) continue;
            if(!w.rows[id]) w.rows[id]=Array.from({length:7},()=>({shifts:[]}));
            w.rows[id][index].shifts=clone(shifts);
        }
    }
    function deactivate(state,id,today) {
        const employee=state.employees.find(e=>e.id===id);
        if(employee) employee.active=false;
        delete state.template[id];
        for(const [key,w] of Object.entries(state.weeks)) {
            if(!w.rows[id] || key<weekStart(today)) continue;
            w.rows[id].forEach((day,i)=>{if(addDays(key,i)>=today) day.shifts=[];});
            if(!w.rows[id].some(d=>d.shifts.length || d.actual)) delete w.rows[id];
        }
    }
    function weeklyChange(state,key,id,index,change) {
        if(!state.exceptions) state.exceptions={};
        if(!state.exceptions[key]) state.exceptions[key]={};
        if(!state.exceptions[key][id]) state.exceptions[key][id]={};
        if(change) state.exceptions[key][id][index]=clone(change);
        else delete state.exceptions[key][id][index];
    }
    function effectiveShift(state,key,id,index) {
        const w=ensureWeek(state,key);
        const change=state.exceptions?.[key]?.[id]?.[index];
        const base=w.rows[id]?.[index]?.shifts || [];
        let shifts=clone(change ? (change.shifts || []) : base);
        const covers=[];
        for(const [source,days] of Object.entries(state.exceptions?.[key] || {})) {
            const entry=days[index];
            if(entry?.coverAssignments) {
                for(const assignment of entry.coverAssignments) if(assignment.coverId===id) {
                    shifts.push(clone(assignment.shift)); covers.push(source);
                }
                continue;
            }
            if(entry?.coverId===id && source!==id) {
                shifts.push(...clone(entry.coverShifts || w.rows[source]?.[index]?.shifts || []));
                covers.push(source);
            }
        }
        return {shifts,change,covers};
    }
    function shiftSlot(s) {
        const m=minutes(s.start);
        if(!Number.isFinite(m)) return 0;
        if(m<360 || m>=1200) return 3;
        if(m<660) return 0;
        if(m<840) return 1;
        return 2;
    }
    function scheduleEntries(state,key,index) {
        const w=ensureWeek(state,key), changes=state.exceptions?.[key] || {}, entries=[];
        for(const e of state.employees) {
            const base=w.rows[e.id]?.[index]?.shifts || [], change=changes[e.id]?.[index];
            const shifts=change ? (change.shifts || []) : base;
            shifts.forEach((shift,n)=>entries.push({source:e.id,assigned:e.id,shift,kind:'shift',index:n}));
            const absent=change?.absences || (change?.reason==='Called out' ? base.map(shift=>({shift})) : []);
            absent.forEach((a,n)=>entries.push({source:e.id,assigned:e.id,shift:a.shift,kind:'absence',index:n}));
            const covers=change?.coverAssignments || (change?.coverId ? (change.coverShifts || base).map(shift=>({shift,coverId:change.coverId})) : []);
            covers.forEach((a,n)=>entries.push({source:e.id,assigned:a.coverId,shift:a.shift,kind:'cover',index:n}));
        }
        return entries;
    }
    function changeParts(state,key,id,index) {
        const base=ensureWeek(state,key).rows[id]?.[index]?.shifts || [];
        const c=state.exceptions?.[key]?.[id]?.[index];
        return {
            shifts:clone(c ? c.shifts || [] : base),
            absences:clone(c?.absences || (c?.reason==='Called out'?base.map(shift=>({shift})):[])),
            coverAssignments:clone(c?.coverAssignments || (c?.coverId?(c.coverShifts || base).map(shift=>({shift,coverId:c.coverId})):[]))
        };
    }
    function updateSlot(state,key,index,entry,owner,shift,scope,action,coverId,today) {
        if(scope==='regular') {
            if(entry) {
                const old=ensureWeek(state,key).rows[entry.source]?.[index]?.shifts || [];
                const n=old.findIndex(s=>JSON.stringify(s)===JSON.stringify(entry.shift));
                if(n>=0) {const next=clone(old);next.splice(n,1);recurringDay(state,entry.source,index,next,key,today);}
            }
            const next=clone(ensureWeek(state,key).rows[owner]?.[index]?.shifts || []);
            if(shift) next.push(clone(shift));
            recurringDay(state,owner,index,next,key,today);
            return;
        }
        if(entry) {
            const parts=changeParts(state,key,entry.source,index);
            const list=entry.kind==='cover'?parts.coverAssignments:entry.kind==='absence'?parts.absences:parts.shifts;
            list.splice(entry.index,1);
            weeklyChange(state,key,entry.source,index,{...parts,reason:'Shift change'});
        }
        if(!shift) return;
        const parts=changeParts(state,key,owner,index);
        if(action==='Called out') parts.absences.push({shift:clone(shift)});
        else if(action==='Covered') parts.coverAssignments.push({shift:clone(shift),coverId});
        else if(shift) parts.shifts.push(clone(shift));
        weeklyChange(state,key,owner,index,{...parts,reason:'Shift change'});
    }
    function hoursClipboard(state,key) {
        return state.employees.filter(e=>e.active).map(e=>{
            let hours=0;
            for(let i=0;i<7;i++) hours+=effectiveShift(state,key,e.id,i).shifts.reduce((n,s)=>n+duration(s),0);
            return e.name+' = '+format(hours);
        }).join('\n');
    }
    function migrateWednesday(state, today) {
        if(state.version===2) return state;
        if(state.version!==1) throw Error('Unsupported schedule version');
        const old=clone(state), weeks={};
        let plan=old.template;
        if(!Object.values(plan).some(days=>days.some(shifts=>shifts.length))) {
            const latest=Object.keys(old.weeks).sort().reverse().find(k=>
                Object.values(old.weeks[k].rows).some(days=>days.some(d=>d.shifts.length)));
            if(latest) plan=plannedRows(old.weeks[latest]);
        }
        const rotated=Object.fromEntries(Object.entries(plan).map(([id,days])=>
            [id,Array.from({length:7},(_,i)=>clone(days[(i+3)%7] || []))]));
        for(const [key,w] of Object.entries(old.weeks).sort()) {
            for(const [id,days] of Object.entries(w.rows)) {
                days.forEach((day,i)=>{
                    const date=addDays(key,i), start=weekStart(date);
                    const index=(dateFrom(date).getDay()+4)%7;
                    if(!weeks[start]) weeks[start]={rows:{}};
                    if(!weeks[start].rows[id]) weeks[start].rows[id]=Array.from({length:7},()=>({shifts:[]}));
                    weeks[start].rows[id][index]=clone(day);
                });
            }
        }
        const result={...old,version:2,template:rotated,weeks};
        applyRecurring(result,rotated,weekStart(today),today);
        return result;
    }
    function migrate(state, today) {
        if(state.version===3) return state;
        if(![1,2].includes(state.version)) throw Error('Unsupported schedule version');
        const old=clone(state), weeks={}, exceptions={};
        let plan=old.template;
        if(!Object.values(plan).some(days=>days.some(shifts=>shifts.length))) {
            const latest=Object.keys(old.weeks).sort().reverse().find(k=>
                Object.values(old.weeks[k].rows).some(days=>days.some(d=>d.shifts.length)));
            if(latest) plan=plannedRows(old.weeks[latest]);
        }
        const template=Object.fromEntries(Object.entries(plan).map(([id,days])=>
            [id,Array.from({length:7},(_,i)=>clone(days[(i+(old.version===2?4:0))%7] || []))]));
        for(const [key,w] of Object.entries(old.weeks)) {
            for(const [id,days] of Object.entries(w.rows)) days.forEach((day,i)=>{
                const date=addDays(key,i), start=sunday(date), index=dateFrom(date).getDay();
                if(!weeks[start]) weeks[start]={rows:{}};
                if(!weeks[start].rows[id]) weeks[start].rows[id]=Array.from({length:7},()=>({shifts:[]}));
                weeks[start].rows[id][index]=clone(day);
            });
        }
        for(const [key,people] of Object.entries(old.exceptions || {})) {
            for(const [id,days] of Object.entries(people)) for(const [index,change] of Object.entries(days)) {
                const date=addDays(key,Number(index)), start=sunday(date), i=dateFrom(date).getDay();
                if(!exceptions[start]) exceptions[start]={};
                if(!exceptions[start][id]) exceptions[start][id]={};
                exceptions[start][id][i]=clone(change);
            }
        }
        return {...old,version:3,template,weeks,exceptions};
    }
    function totals(days) {
        return (days || []).reduce((t,d)=>{t.scheduled+=planned(d); t.actual+=actual(d); if(!d.actual && planned(d)>0)t.estimated=true; return t;},{scheduled:0,actual:0,estimated:false});
    }
    function format(n) { return String(Math.round(n*10000)/10000); }
    function clipboard(employees,week,mode) {
        return employees.map(e=>e.name+' = '+format(totals(week.rows[e.id])[mode])).join('\n');
    }
    function coverage(week, previousWeek) {
        const intervals=[], overlaps=[];
        if(previousWeek) {
            for(const days of Object.values(previousWeek.rows)) {
                for(const s of days[6]?.shifts || []) {
                    if(validShift(s)) {
                        const [a,b]=interval(s).map(x=>x-1440);
                        if(b>0) intervals.push([Math.max(0,a),b]);
                    }
                }
            }
        }
        for (const [id,days] of Object.entries(week.rows)) {
            const person=[];
            days.forEach((d,i)=>(d.shifts || []).forEach(s=>{
                if (!validShift(s)) return;
                const [a,b]=interval(s).map(x=>x+i*1440);
                intervals.push([a,b]); person.push([a,b]);
            }));
            person.sort((a,b)=>a[0]-b[0]);
            let end=-1;
            for(const [a,b] of person) { if(a<end) overlaps.push(id); end=Math.max(end,b); }
        }
        intervals.sort((a,b)=>a[0]-b[0]);
        const gaps=[]; let end=0;
        for(const [a,b] of intervals) { if(a>end && end<10080) gaps.push([end,Math.min(a,10080)]); end=Math.max(end,b); }
        if(end<10080) gaps.push([end,10080]);
        return {gaps,overlaps:[...new Set(overlaps)]};
    }
    return {clone,dateKey,dateFrom,addDays,sunday,weekStart,presets,availablePresets,ensureShiftOptions,initial,minutes,interval,validShift,duration,planned,actual,makeWeek,ensureWeek,plannedRows,fromPlan,applyRecurring,recurringDay,deactivate,weeklyChange,effectiveShift,shiftSlot,scheduleEntries,changeParts,updateSlot,hoursClipboard,migrate,totals,format,clipboard,coverage};
});
