(function() {
    'use strict';
    const C = ScheduleCore, $ = id => document.getElementById(id);
    const key = 'syncventoryWeeklyScheduleV1';
    const today = () => C.dateKey(new Date());
    let state = C.initial(), storageOK = true, weekKey = C.weekStart(today()), mode = 'scheduled';
    let editorDay = null;
    const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,9);
    const message = text => { $('status').textContent = text + (storageOK ? '' : ' Changes could not be saved in this browser. Export a backup.'); };
    function validate(s) {
        return s && [1,2].includes(s.version) && Array.isArray(s.employees) && Array.isArray(s.presets) &&
            s.template && typeof s.template==='object' && s.weeks && typeof s.weeks==='object' &&
            s.employees.every(e=>e && typeof e.id==='string' && typeof e.name==='string') &&
            s.presets.every(p=>p && typeof p.id==='string' && typeof p.name==='string') &&
            Object.values(s.weeks).every(w=>w && w.rows && Object.values(w.rows).every(days=>
                Array.isArray(days) && days.length===7 && days.every(d=>d && Array.isArray(d.shifts) &&
                    (!d.actual || Number.isFinite(d.actual.hours) && d.actual.hours>=0))));
    }
    try {
        const raw = localStorage.getItem(key);
        if(raw) {
            const parsed=JSON.parse(raw);
            if(!validate(parsed)) throw Error('Invalid saved schedule');
            state=C.migrate(parsed,today());
            const needsOptions=!state.extraShiftOptionsAdded;
            C.ensureShiftOptions(state);
            if(parsed.version===1 || needsOptions) localStorage.setItem(key,JSON.stringify(state));
        }
    } catch(e) { storageOK=false; message('Could not load saved schedule. Export or import a backup before saving changes.'); }
    C.ensureShiftOptions(state);
    try { document.body.classList.toggle('dark-mode',localStorage.getItem('syncventoryTheme')==='dark'); } catch(e) {}
    function save() {
        try { localStorage.setItem(key,JSON.stringify(state)); storageOK=true; }
        catch(e) { storageOK=false; }
        message(storageOK?'Saved on this device.':'');
    }
    function week() { return C.ensureWeek(state,weekKey); }
    function employees() {
        const rows=week().rows;
        for(const e of state.employees.filter(e=>e.active)) if(!rows[e.id]) rows[e.id]=Array.from({length:7},()=>({shifts:[]}));
        return state.employees.filter(e=>rows[e.id]);
    }
    const dateLabel = k => C.dateFrom(k).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
    function timeLabel(t) {
        if(!/^\d\d:\d\d$/.test(t||'')) return '';
        const [h,m]=t.split(':').map(Number);
        return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');
    }
    function shiftLabel(s) {
        if(Number.isFinite(s.hours)) return C.format(s.hours)+' h';
        const startDay=Number(s.startOffset||0), endDay=Number(s.endOffset||0);
        return timeLabel(s.start)+(startDay?' (next day)':'')+' – '+timeLabel(s.end)+
            (endDay && !startDay?' (next day)':'');
    }
    function render() {
        const w=week(), people=employees();
        $('weekLabel').textContent=dateLabel(weekKey)+' – '+dateLabel(C.addDays(weekKey,6))+', '+C.dateFrom(C.addDays(weekKey,6)).getFullYear();
        $('viewHelp').textContent=mode==='scheduled'?'Select a day to edit the recurring schedule. Changes repeat every week.':'Select a day to review actual hours or record a callout for this week only.';
        let html='<table class="schedule-table"><thead><tr><th scope="col">Employee</th>';
        for(let i=0;i<7;i++) html+='<th scope="col">'+esc(dateLabel(C.addDays(weekKey,i)))+'</th>';
        html+='<th scope="col">Weekly total</th></tr></thead><tbody>';
        const daily=Array.from({length:7},()=>({scheduled:0,actual:0}));
        let scheduled=0, actual=0;
        for(const e of people) {
            const days=w.rows[e.id], t=C.totals(days);
            scheduled+=t.scheduled; actual+=t.actual;
            html+='<tr><th scope="row">'+esc(e.name)+(e.active?'':' (inactive)')+'</th>';
            days.forEach((d,i)=>{
                const p=C.planned(d), a=C.actual(d);
                daily[i].scheduled+=p; daily[i].actual+=a;
                const changed=mode==='actual' && a!==p;
                let label=mode==='actual'?C.format(a)+' h':(d.shifts.length?d.shifts.map(s=>esc(shiftLabel(s))).join('<br>'):'OFF');
                let sub=mode==='actual'?(d.actual?'Reviewed':'Estimate'):C.format(p)+' h';
                html+='<td class="'+(changed?'changed':'')+'"><button type="button" data-person="'+esc(e.id)+'" data-day="'+i+'" aria-label="'+esc(e.name+' '+dateLabel(C.addDays(weekKey,i))+' edit')+'">'+label+'<small>'+sub+'</small></button></td>';
            });
            html+='<td class="'+(t[mode]>40?'over':'')+'">'+C.format(t[mode])+' h';
            html+='<small>Scheduled '+C.format(t.scheduled)+' · Actual '+C.format(t.actual)+' · Δ '+C.format(t.actual-t.scheduled)+'</small>';
            html+='</td></tr>';
        }
        html+='<tr><th scope="row">Daily total</th>'+daily.map(d=>'<td>'+C.format(d[mode])+' h</td>').join('')+'<td>'+C.format(mode==='actual'?actual:scheduled)+' h</td></tr></tbody></table>';
        $('grid').innerHTML=html;
        $('summary').innerHTML=['Scheduled '+C.format(scheduled)+' h','Actual '+C.format(actual)+' h','Difference '+C.format(actual-scheduled)+' h'].map(x=>'<span>'+esc(x)+'</span>').join('');
        const c=C.coverage(w,state.weeks[C.addDays(weekKey,-7)]), names=id=>state.employees.find(e=>e.id===id)?.name || id;
        const gapText=([a,b])=>{
            const stamp=n=>dateLabel(C.addDays(weekKey,Math.floor(n/1440)))+' '+timeLabel(String(Math.floor(n%1440/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'));
            return stamp(a)+' – '+stamp(b);
        };
        $('coverage').innerHTML='<h3>Schedule coverage</h3>'+
            (c.overlaps.length?'<p class="over">Overlapping shifts for '+esc(c.overlaps.map(names).join(', '))+'.</p>':'')+
            (c.gaps.length?'<details><summary>'+c.gaps.length+' coverage gap(s)</summary><ul>'+c.gaps.map(g=>'<li>'+esc(gapText(g))+'</li>').join('')+'</ul></details>':'<p>No gaps in scheduled timed shifts.</p>')+
            '<small>Hours-only entries do not count toward coverage. Week boundaries are checked within this week.</small>';
    }
    function openDialog(html) {
        $('dialogContent').innerHTML=html;
        if(!$('editor').open) $('editor').showModal();
    }
    function close() { $('editor').close(); editorDay=null; }
    $('closeDialog').onclick=close;
    $('editor').addEventListener('close',()=>{editorDay=null;});
    function changed() { save(); render(); }
    function openDay(id,i) {
        editorDay={id,i};
        const e=state.employees.find(p=>p.id===id), d=week().rows[id][i], date=C.addDays(weekKey,i);
        const choices=C.availablePresets(state.presets,date);
        if(mode==='scheduled') {
            let shifts=C.clone(d.shifts);
            function draw() {
                openDialog('<h2 id="dialogTitle">'+esc(e.name+' · '+dateLabel(date))+'</h2>'+
                    '<label>Shift preset<select id="presetChoice"><option value="">Choose a preset</option>'+choices.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+' · '+shiftLabel(p))+'</option>').join('')+'</select></label>'+
                    '<div class="schedule-actions"><button id="addPreset">Add preset</button><button id="addCustom">Add custom time</button><button id="addHours">Add hours only</button><button id="offDay">OFF</button></div>'+
                    '<div id="shiftList">'+shifts.map((s,n)=>'<div class="schedule-item"><strong>Shift '+(n+1)+'</strong>'+
                        (Number.isFinite(s.hours)?'<label>Hours<input data-index="'+n+'" data-field="hours" type="number" min="0" max="48" step="any" value="'+esc(s.hours)+'"></label>':
                        '<div class="schedule-fields">'+['start','end'].map(f=>'<label>'+f+'<input data-index="'+n+'" data-field="'+f+'" type="time" value="'+esc(s[f])+'"></label>').join('')+
                        ['startOffset','endOffset'].map(f=>'<label>'+(f==='startOffset'?'Start date':'End date')+'<select data-index="'+n+'" data-field="'+f+'">'+[0,1].map(v=>'<option value="'+v+'" '+((s[f]||0)===v?'selected':'')+'>'+esc(dateLabel(C.addDays(date,v)))+'</option>').join('')+'</select></label>').join('')+'</div>')+
                        '<button class="danger" data-remove="'+n+'">Remove shift</button></div>').join('')+'</div>'+
                    '<p id="editError" role="alert"></p><button id="saveDay">Save day</button>');
                $('presetChoice').onchange=()=>{};
                $('addPreset').onclick=()=>{const p=choices.find(x=>x.id===$('presetChoice').value); if(p){shifts.push(C.clone(p));draw();}};
                $('addCustom').onclick=()=>{shifts.push({start:'08:00',end:'16:00',startOffset:0,endOffset:0});draw();};
                $('addHours').onclick=()=>{shifts.push({hours:8});draw();};
                $('offDay').onclick=()=>{shifts=[];draw();};
                $('shiftList').querySelectorAll('[data-field]').forEach(el=>el.onchange=()=>{
                    shifts[+el.dataset.index][el.dataset.field]=el.dataset.field==='hours'||el.dataset.field.endsWith('Offset')?Number(el.value):el.value;
                });
                $('shiftList').querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{shifts.splice(+el.dataset.remove,1);draw();});
                $('saveDay').onclick=()=>{
                    if(shifts.some(s=>Number.isFinite(s.hours)?s.hours<0||s.hours>48:!C.validShift(s))) { $('editError').textContent='Enter valid times and dates, with the end after the start.'; return; }
                    d.shifts=shifts;
                    if(e.active) C.recurringDay(state,id,i,shifts,weekKey,today());
                    close(); changed();
                };
            }
            draw();
        } else {
            const p=C.planned(d), a=d.actual;
            let hours=C.actual(d), start=a?.start || d.shifts.find(s=>s.start)?.start || '08:00',
                end=a?.end || [...d.shifts].reverse().find(s=>s.end)?.end || '16:00',
                offset=a?.offset ?? ([...d.shifts].reverse().find(s=>s.end)?.endOffset || 0);
            openDialog('<h2 id="dialogTitle">'+esc(e.name+' · '+dateLabel(date))+'</h2><p>Scheduled '+C.format(p)+' h · '+(a?'Reviewed':'Estimate')+'</p>'+
                '<label>Actual daily hours<input id="actualHours" type="number" min="0" max="48" step="any" value="'+hours+'"></label>'+
                '<div class="schedule-actions">'+[-1,-.5,-.25,.25,.5,1].map(n=>'<button data-add="'+n+'">'+(n>0?'+':'')+C.format(n*60)+' min</button>').join('')+'</div>'+
                '<details><summary>Enter clock-in and clock-out</summary><div class="schedule-fields"><label>Clock in<input id="clockIn" type="time" value="'+esc(start)+'"></label><label>Clock out<input id="clockOut" type="time" value="'+esc(end)+'"></label><label>Clock out date<select id="clockOffset"><option value="0">Same day</option><option value="1" '+(offset?'selected':'')+'>Next day</option></select></label></div><button id="calcClock">Calculate hours</button></details>'+
                '<label>Adjustment<select id="reason">'+['','Called Out','Left Early','Stayed Late','Covered a Shift'].map(r=>'<option '+(a?.reason===r?'selected':'')+' value="'+esc(r)+'">'+esc(r||'None')+'</option>').join('')+'</select></label>'+
                '<label>Notes<textarea id="notes">'+esc(a?.notes||'')+'</textarea></label><p id="editError" role="alert"></p>'+
                '<div class="schedule-actions"><button id="saveDay">Save actual hours</button><button id="resetActual">Reset to Scheduled Hours</button></div>');
            let clockCalculated = false;
            $('actualHours').oninput=()=>{clockCalculated=false;};
            document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{clockCalculated=false;$('actualHours').value=Math.max(0,Number($('actualHours').value)+Number(b.dataset.add));});
            $('reason').onchange=()=>{if($('reason').value==='Called Out') $('actualHours').value=0;};
            $('calcClock').onclick=()=>{
                const s={start:$('clockIn').value,end:$('clockOut').value,startOffset:0,endOffset:Number($('clockOffset').value)};
                if(!C.validShift(s)){ $('editError').textContent='Clock-out must follow clock-in.'; return; }
                $('actualHours').value=C.duration(s); clockCalculated=true; $('editError').textContent='';
            };
            $('saveDay').onclick=()=>{
                const h=Number($('actualHours').value);
                if($('actualHours').value==='' || !Number.isFinite(h) || h<0 || h>48){$('editError').textContent='Enter hours between 0 and 48.';return;}
                d.actual={hours:h,reason:$('reason').value,notes:$('notes').value};
                if(clockCalculated) Object.assign(d.actual,{start:$('clockIn').value,end:$('clockOut').value,offset:Number($('clockOffset').value)});
                else if(a && h===a.hours && a.start) Object.assign(d.actual,{start:a.start,end:a.end,offset:a.offset});
                close(); changed();
            };
            $('resetActual').onclick=()=>{delete d.actual;close();changed();};
        }
    }
    $('grid').onclick=e=>{const b=e.target.closest('[data-person]');if(b)openDay(b.dataset.person,Number(b.dataset.day));};
    function navigate(k) { weekKey=k; render(); }
    $('prev').onclick=()=>navigate(C.addDays(weekKey,-7));
    $('next').onclick=()=>navigate(C.addDays(weekKey,7));
    $('current').onclick=()=>navigate(C.weekStart(today()));
    document.querySelectorAll('[name=view]').forEach(r=>r.onchange=()=>{mode=r.value;render();});
    $('saveDefault').onclick=()=>{C.applyRecurring(state,C.plannedRows(week()),weekKey,today());save();render();};
    $('copyPrevious').onclick=()=>{
        if(!confirm('Use the previous week’s shifts as the recurring schedule? Actual adjustments will be kept.'))return;
        const prev=C.ensureWeek(state,C.addDays(weekKey,-7)), w=week(), plan=C.plannedRows(prev);
        replacePlan(w,plan); changed();
    };
    function replacePlan(w,plan) {
        for(const e of state.employees.filter(e=>e.active)) {
            const days=w.rows[e.id] || Array.from({length:7},()=>({shifts:[]}));
            days.forEach((d,i)=>{d.shifts=C.clone(plan[e.id]?.[i] || []);});
            w.rows[e.id]=days;
        }
        C.applyRecurring(state,C.plannedRows(w),weekKey,today());
    }
    $('resetDefault').onclick=()=>{if(confirm('Restore the recurring schedule in this week?')){replacePlan(week(),state.template);changed();}};
    $('clear').onclick=()=>{if(confirm('Clear the recurring schedule for current and future weeks? Actual adjustments will be kept.')){replacePlan(week(),{});changed();}};
    async function copy(which) {
        if(which==='actual' && C.totals(Object.values(week().rows).flat()).estimated &&
            !confirm('Some actual hours are estimates. Copy them anyway?')) return;
        const value=C.clipboard(employees(),week(),which);
        try {
            if(!navigator.clipboard?.writeText) throw Error('Clipboard unavailable');
            await navigator.clipboard.writeText(value); message('Copied '+which+' hours.');
        } catch(e) {
            openDialog('<h2 id="dialogTitle">Copy hours manually</h2><p>Clipboard access is unavailable. Select and copy the text below.</p><textarea id="copyText" readonly rows="9">'+esc(value)+'</textarea>');
            $('copyText').focus(); $('copyText').select(); message('Clipboard write failed.');
        }
    }
    $('copyScheduled').onclick=()=>copy('scheduled');
    $('copyActual').onclick=()=>copy('actual');
    function manage() {
        openDialog('<h2 id="dialogTitle">Manage employees &amp; shifts</h2><h3>Employees</h3>'+
            state.employees.map((e,i)=>'<div class="schedule-item"><label>Name<input data-name="'+i+'" value="'+esc(e.name)+'"></label>'+
                '<label><input type="checkbox" data-active="'+i+'" '+(e.active?'checked':'')+'> Active</label>'+
                '<div class="schedule-actions"><button data-up="'+i+'" '+(!i?'disabled':'')+'>Move up</button><button data-down="'+i+'" '+(i===state.employees.length-1?'disabled':'')+'>Move down</button>'+
                '<button data-delete="'+i+'" class="danger">Remove</button></div></div>').join('')+
            '<label>New employee<input id="newName"></label><button id="addEmployee">Add employee</button>'+
            '<h3>Shift presets</h3>'+state.presets.map((p,i)=>'<div class="schedule-item"><label>Name<input data-pname="'+i+'" value="'+esc(p.name)+'"></label>'+
                '<div class="schedule-fields"><label>Start<input type="time" data-pstart="'+i+'" value="'+esc(p.start)+'"></label>'+
                '<label>End<input type="time" data-pend="'+i+'" value="'+esc(p.end)+'"></label>'+
                '<label>Day group<select data-pgroup="'+i+'">'+[['weekday','Sunday–Thursday'],['weekend','Friday–Saturday'],['any','All days']].map(([v,l])=>'<option value="'+v+'" '+(p.group===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
                '<label>Start offset<select data-pso="'+i+'">'+[0,1].map(v=>'<option '+(p.startOffset===v?'selected':'')+' value="'+v+'">'+(v?'Next day':'Schedule day')+'</option>').join('')+'</select></label>'+
                '<label>End offset<select data-peo="'+i+'">'+[0,1].map(v=>'<option '+(p.endOffset===v?'selected':'')+' value="'+v+'">'+(v?'Next day':'Schedule day')+'</option>').join('')+'</select></label></div>'+
                '<button class="danger" data-pdelete="'+i+'">Delete preset</button></div>').join('')+
            '<button id="newPreset">Add preset</button><p id="manageError" role="alert"></p><div class="schedule-actions"><button id="saveManage">Save changes</button></div>'+
            '<h3>Schedule backup</h3><div class="schedule-actions"><button id="exportBackup">Export JSON</button><label>Import JSON<input id="importBackup" type="file" accept=".json,application/json"></label></div>');
        function collect() {
            state.employees.forEach((e,i)=>{
                e.name=document.querySelector('[data-name="'+i+'"]').value.trim() || e.name;
                const active=document.querySelector('[data-active="'+i+'"]').checked;
                if(e.active && !active) C.deactivate(state,e.id,today());
                else e.active=active;
            });
            state.presets.forEach((p,i)=>{
                for(const [attr,prop] of [['pname','name'],['pstart','start'],['pend','end'],['pgroup','group'],['pso','startOffset'],['peo','endOffset']]) {
                    const v=document.querySelector('[data-'+attr+'="'+i+'"]').value;
                    p[prop]=attr==='pso'||attr==='peo'?Number(v):v;
                }
            });
        }
        // Use querySelector for fields, since the helper selects IDs.
        $('dialogContent').querySelectorAll('input,select').forEach(el=>el.addEventListener('change',()=>{
            // Changes are collected on save or before a structural edit.
        }));
        $('addEmployee').onclick=()=>{const n=$('newName').value.trim();if(!n)return;collect();state.employees.push({id:uid(),name:n,active:true});save();render();manage();};
        document.querySelectorAll('[data-up],[data-down],[data-delete],[data-pdelete]').forEach(b=>b.onclick=()=>{
            collect();
            if(b.dataset.up!==undefined || b.dataset.down!==undefined) {
                const i=Number(b.dataset.up??b.dataset.down), j=i+(b.dataset.up!==undefined?-1:1);
                [state.employees[i],state.employees[j]]=[state.employees[j],state.employees[i]];
            } else if(b.dataset.delete!==undefined) C.deactivate(state,state.employees[+b.dataset.delete].id,today());
            else state.presets.splice(+b.dataset.pdelete,1);
            save();render();manage();
        });
        $('newPreset').onclick=()=>{collect();state.presets.push({id:uid(),name:'New shift',start:'08:00',end:'16:00',startOffset:0,endOffset:0,group:'any'});save();manage();};
        $('saveManage').onclick=()=>{
            const before=C.clone(state); collect();
            if(state.presets.some(p=>!p.name || !C.validShift(p))) {state=before; $('manageError').textContent='Each preset needs a name and a valid time range.';return;}
            save();close();render();
        };
        $('exportBackup').onclick=()=>{
            const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
            const a=document.createElement('a');a.href=url;a.download='Syncventory-Schedule.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        };
        $('importBackup').onchange=async ev=>{
            const file=ev.target.files[0]; if(!file)return;
            try { const data=JSON.parse(await file.text());if(!validate(data))throw Error();
                if(confirm('Replace the schedule on this device with this backup?')){state=C.migrate(data,today());C.ensureShiftOptions(state);save();close();render();}
            } catch(e){$('manageError').textContent='Could not import this schedule backup.';}
        };
    }
    $('manage').onclick=manage;
    render();
})();
