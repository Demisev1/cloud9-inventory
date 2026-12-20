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
    function initial() {
        return {version:1, employees:names.map((name,i)=>({id:'e'+i,name,active:true})), presets:presets(), template:{}, weeks:{}};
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
    return {clone,dateKey,dateFrom,addDays,sunday,presets,initial,minutes,interval,validShift,duration,planned,actual,makeWeek,ensureWeek,plannedRows,fromPlan,totals,format,clipboard,coverage};
});
