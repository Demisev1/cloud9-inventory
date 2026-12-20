(function() {
    'use strict';
    const C=ScheduleCore, $=id=>document.getElementById(id);
    const key='syncventoryWeeklyScheduleV1';
    const today=()=>C.dateKey(new Date()), current=C.weekStart(today());
    const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    let state=C.initial(), weekKey=current, storageOK=true;
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
    function validate(s) {
        return s && [1,2,3].includes(s.version) && Array.isArray(s.employees) && Array.isArray(s.presets) &&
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
            const needsSave=!data.scheduleChangesMigrated || data.version!==3;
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
    const slots=['1st Shift','2nd Shift','3rd Shift','Overnight'];
    const defaults=[
        {start:'08:30',end:'16:30',startOffset:0,endOffset:0},
        {start:'12:00',end:'20:00',startOffset:0,endOffset:0},
        {start:'14:00',end:'22:00',startOffset:0,endOffset:0},
        {start:'22:00',end:'09:00',startOffset:0,endOffset:1}
    ];
    function render() {
        const distance=Math.round((C.dateFrom(weekKey)-C.dateFrom(current))/604800000);
        $('weekLabel').textContent=distance===0?'This week':distance===1?'Next week':distance===-1?'Last week':
            Math.abs(distance)+' weeks '+(distance>0?'ahead':'ago');
        employees();
        const entries=days.map((_,i)=>C.scheduleEntries(state,weekKey,i));
        let html='<table class="schedule-table shift-grid"><thead><tr><th scope="col">Shift</th>'+
            days.map(d=>'<th scope="col">'+d+'</th>').join('')+'</tr></thead><tbody>';
        for(let slot=0;slot<4;slot++) {
            html+='<tr><th scope="row">'+slots[slot]+'</th>';
            days.forEach((day,i)=>{
                html+='<td>';
                entries[i].forEach((entry,n)=>{
                    if(C.shiftSlot(entry.shift)!==slot) return;
                    const label=entry.kind==='absence'?name(entry.source)+' · Called out':name(entry.assigned);
                    const note=entry.kind==='cover'?'Covering '+name(entry.source):'';
                    html+='<button type="button" class="shift-card '+(entry.kind!=='shift'?'changed':'')+'" data-day="'+i+'" data-entry="'+n+'" data-slot="'+slot+'">'+
                        '<strong>'+esc(label)+'</strong><span>'+esc(shiftLabel(entry.shift))+'</span>'+
                        (note?'<small>'+esc(note)+'</small>':'')+'</button>';
                });
                html+='<button type="button" class="add-shift" data-day="'+i+'" data-slot="'+slot+'">+ Add</button></td>';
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
    function openSlot(day,slot,entry) {
        const shift=entry?.shift || defaults[slot], owner=entry?.source || '';
        const people=state.employees.filter(e=>e.active);
        const option=(e,selected)=>'<option value="'+esc(e.id)+'" '+(e.id===selected?'selected':'')+'>'+esc(e.name)+'</option>';
        const hasChange=owner && !!state.exceptions?.[weekKey]?.[owner]?.[day];
        const scope=entry && (entry.kind!=='shift' || hasChange)?'week':'regular';
        const action=entry?.kind==='absence'?'Called out':entry?.kind==='cover'?'Covered':'Scheduled';
        const initial=Number.isFinite(shift.hours)?defaults[slot]:shift;
        openDialog('<h2 id="dialogTitle">'+esc(days[day]+' · '+slots[slot])+'</h2>'+
            '<label>Employee<select id="owner"><option value="">Choose employee</option>'+people.map(e=>option(e,owner)).join('')+'</select></label>'+
            '<label>Start time<input id="start" type="time" value="'+esc(initial.start)+'"></label>'+
            '<label>End time<input id="end" type="time" value="'+esc(initial.end)+'"></label>'+
            '<label><input id="startNext" type="checkbox" '+(initial.startOffset?'checked':'')+'> Starts next day</label>'+
            '<label><input id="endNext" type="checkbox" '+(initial.endOffset?'checked':'')+'> Ends next day</label>'+
            '<label>Save to<select id="scope"><option value="regular" '+(scope==='regular'?'selected':'')+'>Regular schedule</option>'+
            '<option value="week" '+(scope==='week'?'selected':'')+'>This week only</option></select></label>'+
            '<label id="actionLabel">Status<select id="action">'+['Scheduled','Called out','Covered'].map(a=>'<option '+(a===action?'selected':'')+'>'+a+'</option>').join('')+'</select></label>'+
            '<label id="coverLabel">Covering employee<select id="cover"><option value="">Choose employee</option>'+
            people.map(e=>option(e,entry?.kind==='cover'?entry.assigned:'')).join('')+'</select></label>'+
            '<p id="editError" role="alert"></p><div class="schedule-actions"><button id="saveSlot">Save shift</button>'+
            (entry?'<button id="removeSlot" type="button">Remove shift</button>':'')+'</div>');
        function update() {
            $('actionLabel').hidden=$('scope').value!=='week';
            $('coverLabel').hidden=$('scope').value!=='week' || $('action').value!=='Covered';
        }
        $('scope').onchange=$('action').onchange=update; update();
        function submit(remove) {
            const id=$('owner').value, scope=$('scope').value;
            if(!id) { $('editError').textContent='Choose an employee.';return; }
            const s={start:$('start').value,end:$('end').value,startOffset:$('startNext').checked?1:0,endOffset:$('endNext').checked?1:0};
            if(!remove && !C.validShift(s)) { $('editError').textContent='Enter a valid start and end time.';return; }
            const action=scope==='week'?$('action').value:'Scheduled', cover=$('cover').value;
            if(!remove && action==='Covered' && (!cover || cover===id)) { $('editError').textContent='Choose a different covering employee.';return; }
            if(scope==='regular' && entry?.kind==='cover') { $('editError').textContent='Use This week only to edit coverage.';return; }
            C.updateSlot(state,weekKey,day,entry,id,remove?null:s,scope,remove?'Scheduled':action,cover,today());
            save();close();render();
        }
        $('saveSlot').onclick=()=>submit(false);
        if($('removeSlot')) $('removeSlot').onclick=()=>submit(true);
    }
    $('grid').onclick=e=>{
        const b=e.target.closest('[data-day]'); if(!b) return;
        const day=Number(b.dataset.day), slot=Number(b.dataset.slot);
        const entry=b.dataset.entry===undefined?null:C.scheduleEntries(state,weekKey,day)[Number(b.dataset.entry)];
        openSlot(day,slot,entry);
    };
    $('prev').onclick=()=>{weekKey=C.addDays(weekKey,-7);render();};
    $('next').onclick=()=>{weekKey=C.addDays(weekKey,7);render();};
    $('current').onclick=()=>{weekKey=current;render();};
    function legacyCopy(value) {
        let field;
        try {
            field=document.createElement('textarea');
            field.value=value;
            field.setAttribute('readonly','');
            field.style.cssText='position:fixed;left:0;top:0;opacity:0;font-size:16px';
            document.body.appendChild(field);
            field.focus(); field.select(); field.setSelectionRange(0,field.value.length);
            return !!document.execCommand('copy');
        } catch(e) { return false; }
        finally { if(field) field.remove(); }
    }
    async function copyText(value) {
        if(legacyCopy(value)) return true;
        try {
            if(!navigator.clipboard?.writeText) return false;
            await navigator.clipboard.writeText(value); return true;
        } catch(e) { return false; }
    }
    $('copyHours').onclick=async()=>{
        const value=C.hoursClipboard(state,weekKey);
        if(await copyText(value)) { message('Hours copied.'); return; }
        openDialog('<h2 id="dialogTitle">Copy hours</h2><p>Copy the text below or select it manually.</p>'+
            '<textarea id="copyText" rows="9" readonly>'+esc(value)+'</textarea>'+
            '<div class="schedule-actions"><button id="retryCopy" type="button">Copy hours</button></div>'+
            '<p id="copyStatus" role="status"></p>');
        const field=$('copyText'); field.focus(); field.select(); field.setSelectionRange(0,field.value.length);
        $('retryCopy').onclick=async()=>{
            if(await copyText(value)) { close(); message('Hours copied.'); }
            else {
                field.focus(); field.select(); field.setSelectionRange(0,field.value.length);
                $('copyStatus').textContent='Text selected. Use your device’s Copy command.';
            }
        };
    };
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


