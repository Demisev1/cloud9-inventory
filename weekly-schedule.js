(function() {
    'use strict';
    const C=ScheduleCore, $=id=>document.getElementById(id);
    const key='syncventoryWeeklyScheduleV1';
    const today=()=>C.dateKey(new Date()), current=C.weekStart(today());
    const days=['Wednesday','Thursday','Friday','Saturday','Sunday','Monday','Tuesday'];
    let state=C.initial(), weekKey=current, storageOK=true;
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
    function validate(s) {
        return s && [1,2].includes(s.version) && Array.isArray(s.employees) && Array.isArray(s.presets) &&
            s.template && s.weeks && s.employees.every(e=>e && typeof e.id==='string' && typeof e.name==='string') &&
            Object.values(s.weeks).every(w=>w && w.rows && Object.values(w.rows).every(days=>
                Array.isArray(days) && days.length===7 && days.every(d=>d && Array.isArray(d.shifts))));
    }
    function prepare(s) {
        s=C.migrate(s,today()); C.ensureShiftOptions(s);
        if(!s.scheduleChangesMigrated) {
            for(const [k,w] of Object.entries(s.weeks)) for(const [id,days] of Object.entries(w.rows))
                days.forEach((d,i)=>{
                    if(d.actual?.reason==='Called Out' && !s.exceptions?.[k]?.[id]?.[i])
                        C.weeklyChange(s,k,id,i,{shifts:[],reason:'Called out'});
                });
            s.scheduleChangesMigrated=true;
        }
        return s;
    }
    function message(t) { $('status').textContent=t+(storageOK?'':' Changes could not be saved. Export a backup.'); }
    try {
        const raw=localStorage.getItem(key);
        if(raw) {
            const data=JSON.parse(raw);
            if(!validate(data)) throw Error('Invalid schedule');
            const needsSave=!data.scheduleChangesMigrated || data.version===1;
            state=prepare(data);
            if(needsSave) localStorage.setItem(key,JSON.stringify(state));
        } else state=prepare(state);
    } catch(e) { storageOK=false; message('Could not load the saved schedule.'); }
    try { document.body.classList.toggle('dark-mode',localStorage.getItem('syncventoryTheme')==='dark'); } catch(e) {}
    function save() {
        try { localStorage.setItem(key,JSON.stringify(state)); storageOK=true; } catch(e) { storageOK=false; }
        message('Schedule saved.');
    }
    function week() { return C.ensureWeek(state,weekKey); }
    function employees() {
        const rows=week().rows;
        for(const e of state.employees.filter(e=>e.active))
            if(!rows[e.id]) rows[e.id]=Array.from({length:7},()=>({shifts:[]}));
        return state.employees.filter(e=>rows[e.id]);
    }
    function timeLabel(t) {
        if(!/^\d\d:\d\d$/.test(t||'')) return '';
        const [h,m]=t.split(':').map(Number);
        return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');
    }
    function shiftLabel(s) {
        if(Number.isFinite(s.hours)) return 'Hours only';
        return timeLabel(s.start)+(s.startOffset?' (next day)':'')+' - '+timeLabel(s.end)+
            (s.endOffset && !s.startOffset?' (next day)':'');
    }
    function name(id) { return state.employees.find(e=>e.id===id)?.name || ''; }
    function render() {
        const distance=Math.round((C.dateFrom(weekKey)-C.dateFrom(current))/604800000);
        $('weekLabel').textContent=distance===0?'This week':distance===1?'Next week':distance===-1?'Last week':
            Math.abs(distance)+' weeks '+(distance>0?'ahead':'ago');
        let html='<table class="schedule-table"><thead><tr><th scope="col">Employee</th>'+
            days.map(d=>'<th scope="col">'+d+'</th>').join('')+'</tr></thead><tbody>';
        for(const e of employees()) {
            html+='<tr><th scope="row">'+esc(e.name)+(e.active?'':' (inactive)')+'</th>';
            days.forEach((day,i)=>{
                const result=C.effectiveShift(state,weekKey,e.id,i), change=result.change;
                const label=result.shifts.length?result.shifts.map(s=>esc(shiftLabel(s))).join('<br>'):'OFF';
                let note=change?(change.reason+(change.coverId?' · Covered by '+name(change.coverId):'')):'';
                if(result.covers.length) note+=(note?' · ':'')+'Covering '+result.covers.map(name).join(', ');
                html+='<td class="'+(note?'changed':'')+'"><button type="button" data-person="'+esc(e.id)+'" data-day="'+i+'" aria-label="'+esc(e.name+' '+day+' edit')+'">'+
                    label+(note?'<small>'+esc(note)+'</small>':'')+'</button></td>';
            });
            html+='</tr>';
        }
        $('grid').innerHTML=html+'</tbody></table>';
    }
    function openDialog(html) {
        $('dialogContent').innerHTML=html;
        if(!$('editor').open) $('editor').showModal();
    }
    function close() { $('editor').close(); }
    $('closeDialog').onclick=close;
    function openDay(id,i) {
        const d=week().rows[id][i], previous=state.exceptions?.[weekKey]?.[id]?.[i];
        const choices=C.availablePresets(state.presets,C.addDays(weekKey,i));
        const options='<option value="keep">Keep current shift</option><option value="off">OFF</option>'+
            choices.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+' · '+shiftLabel(p))+'</option>').join('')+
            '<option value="custom">Custom shift</option>';
        openDialog('<h2 id="dialogTitle">'+esc(name(id)+' · '+days[i])+'</h2>'+
            '<label>Apply change to<select id="scope"><option value="regular">Regular schedule (every week)</option>'+
            '<option value="week">This week only</option></select></label>'+
            '<div id="weekOptions" hidden><label>Change type<select id="reason"><option value="Called out">Called out</option>'+
            '<option value="Covered">Covered by someone</option><option value="Shift change">Shift change</option></select></label>'+
            '<label id="coverLabel" hidden>Covering employee<select id="coverPerson"><option value="">Choose employee</option>'+
            employees().filter(e=>e.active && e.id!==id).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+'</option>').join('')+'</select></label></div>'+
            '<div id="shiftOptions"><label>Shift<select id="shiftChoice">'+options+'</select></label>'+
            '<div id="customFields" hidden><div class="schedule-fields"><label>Start<input id="start" type="time" value="08:00"></label>'+
            '<label>End<input id="end" type="time" value="16:00"></label></div>'+
            '<label><input id="nextDay" type="checkbox"> Ends next day</label></div></div>'+
            '<p id="editError" role="alert"></p><div class="schedule-actions"><button id="saveDay">Save shift</button>'+
            '<button id="resetChange" type="button">Remove this week’s change</button></div>');
        const scope=$('scope'), reason=$('reason');
        function update() {
            const weekly=scope.value==='week';
            $('weekOptions').hidden=!weekly;
            $('coverLabel').hidden=!weekly || reason.value!=='Covered';
            $('shiftOptions').hidden=weekly && reason.value!=='Shift change';
            $('customFields').hidden=$('shiftChoice').value!=='custom';
            $('resetChange').hidden=!previous;
        }
        if(previous) {
            scope.value='week';
            reason.value=previous.reason==='Covered'?'Covered':previous.reason==='Called out'?'Called out':'Shift change';
            $('coverPerson').value=previous.coverId||'';
        }
        scope.onchange=reason.onchange=$('shiftChoice').onchange=update;
        $('resetChange').onclick=()=>{C.weeklyChange(state,weekKey,id,i,null);save();close();render();};
        $('saveDay').onclick=()=>{
            const weekly=scope.value==='week', why=reason.value, choice=$('shiftChoice').value;
            let shifts=C.clone(weekly && previous?previous.shifts:d.shifts);
            if(!weekly || why==='Shift change') {
                if(choice==='off') shifts=[];
                else if(choice==='custom') {
                    const start=$('start').value,end=$('end').value;
                    const s={start,end,startOffset:0,endOffset:$('nextDay').checked?1:0};
                    if(!C.validShift(s)) { $('editError').textContent='Enter a valid shift ending after it starts.'; return; }
                    shifts=[s];
                } else if(choice!=='keep') shifts=[C.clone(choices.find(p=>p.id===choice))];
            }
            if(weekly) {
                const coverId=why==='Covered'?$('coverPerson').value:'';
                if(why==='Covered' && !coverId) { $('editError').textContent='Choose who is covering.'; return; }
                C.weeklyChange(state,weekKey,id,i,{shifts:why==='Shift change'?shifts:[],reason:why,coverId});
            } else {
                d.shifts=shifts;
                if(state.employees.find(e=>e.id===id)?.active) C.recurringDay(state,id,i,shifts,weekKey,today());
            }
            save(); close(); render();
        };
        update();
    }
    $('grid').onclick=e=>{const b=e.target.closest('[data-person]');if(b)openDay(b.dataset.person,Number(b.dataset.day));};
    $('prev').onclick=()=>{weekKey=C.addDays(weekKey,-7);render();};
    $('next').onclick=()=>{weekKey=C.addDays(weekKey,7);render();};
    $('current').onclick=()=>{weekKey=current;render();};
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
                if(confirm('Replace the schedule on this device with this backup?')){state=C.migrate(data,today());save();close();render();}
            } catch(e){$('manageError').textContent='Could not import this schedule backup.';}
        };
    }
    $('manage').onclick=manage;
    render();
})();

