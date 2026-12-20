(function(){
    'use strict';
    const C=ScheduleCore,F=ScheduleHolidays,$=id=>document.getElementById(id);
    const key='syncventoryWeeklyScheduleV1', today=()=>C.dateKey(new Date());
    const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const slots=['1st Shift','2nd Shift','3rd Shift','Overnight'];
    const defaults=[
        {start:'08:30',end:'16:30',startOffset:0,endOffset:0},
        {start:'12:00',end:'20:00',startOffset:0,endOffset:0},
        {start:'14:00',end:'22:00',startOffset:0,endOffset:0},
        {start:'22:00',end:'09:00',startOffset:0,endOffset:1}
    ];
    let state=C.initial(),storageOK=true;
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
    const name=id=>state.employees.find(e=>e.id===id)?.name || '';
    function prepare(data) {
        if(!data || ![1,2,3].includes(data.version) || !Array.isArray(data.employees) ||
            !Array.isArray(data.presets) || !data.template || !data.weeks) throw Error('Invalid schedule');
        const s=C.migrate(data,today());
        C.ensureShiftOptions(s);
        F.initialize(s,today());
        return s;
    }
    function message(t) { $('status').textContent=t+(storageOK?'':' Changes could not be saved on this device.'); }
    try {
        const raw=localStorage.getItem(key);
        if(raw) {
            const data=JSON.parse(raw), needsSave=!data.fixedSchedule || data.version!==3;
            state=prepare(data);
            if(needsSave) localStorage.setItem(key,JSON.stringify(state));
        } else state=prepare(state);
    } catch(e) {storageOK=false;F.initialize(state,today());message('Could not load the saved schedule.');}
    try {document.body.classList.toggle('dark-mode',localStorage.getItem('syncventoryTheme')==='dark');} catch(e) {}
    function save() {
        F.prune(state);
        try {localStorage.setItem(key,JSON.stringify(state));storageOK=true;} catch(e) {storageOK=false;}
        message('Schedule saved.');
    }
    function timeLabel(t) {
        if(!/^\d\d:\d\d$/.test(t||'')) return '';
        const [h,m]=t.split(':').map(Number);
        return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');
    }
    function shiftLabel(s) {
        if(Number.isFinite(s?.hours)) return C.format(s.hours)+' h';
        return timeLabel(s?.start)+(s?.startOffset?' (next day)':'')+' - '+timeLabel(s?.end)+
            (s?.endOffset && !s?.startOffset?' (next day)':'');
    }
    function render() {
        let html='<table class="schedule-table shift-grid"><thead><tr><th scope="col">Shift</th>'+
            days.map(d=>'<th scope="col">'+d+'</th>').join('')+'</tr></thead><tbody>';
        for(let slot=0;slot<4;slot++) {
            html+='<tr><th scope="row">'+slots[slot]+'</th>';
            for(let day=0;day<7;day++) {
                html+='<td>';
                for(const item of state.fixedSchedule.days[day]) {
                    if(C.shiftSlot(item.shift)!==slot) continue;
                    const worker=item.coverId || (item.calledOut?'':item.employeeId);
                    const adjustment=item.adjustment?.employeeId===worker?item.adjustment:null;
                    html+='<button type="button" title="Click to edit coverage or adjust hours" class="shift-card"'+
                        ' data-day="'+day+'" data-id="'+esc(item.id)+'">'+
                        '<strong>'+esc(name(item.employeeId))+'</strong><span>'+esc(shiftLabel(item.shift))+'</span>'+
                        (item.coverId?'<small class="coverage-note">Covered by '+esc(name(item.coverId))+'<br>'+esc(shiftLabel(item.coverShift || item.shift))+'</small>':
                         item.calledOut?'<small>Called out</small>':'')+
                        (adjustment?'<small class="adjustment-note">'+esc(adjustment.reason)+' · '+esc(shiftLabel(adjustment.shift))+'</small>':'')+'</button>';
                }
                html+='<button type="button" class="add-shift" data-day="'+day+'" data-slot="'+slot+'">+ Add</button></td>';
            }
            html+='</tr>';
        }
        $('grid').innerHTML=html+'</tbody></table>';
    }
    function openDialog(html) {
        $('dialogContent').innerHTML=html;
        if(!$('editor').open) $('editor').showModal();
    }
    function close() {$('editor').close();}
    $('closeDialog').onclick=close;
    function openSlot(day,slot,item) {
        const shift=item?.shift || defaults[slot], coverShift=item?.coverShift || shift;
        const people=state.employees.filter(e=>e.active);
        const options=selected=>people.map(e=>'<option value="'+esc(e.id)+'" '+(e.id===selected?'selected':'')+'>'+esc(e.name)+'</option>').join('');
        function timeFields(prefix,s) {
            return '<div class="schedule-fields"><label>Start time<input id="'+prefix+'Start" type="time" value="'+esc(s.start || '08:00')+'"></label>'+
                '<label>End time<input id="'+prefix+'End" type="time" value="'+esc(s.end || '16:00')+'"></label></div>'+
                '<label><input id="'+prefix+'StartNext" type="checkbox" '+(s.startOffset?'checked':'')+'> Starts next day</label>'+
                '<label><input id="'+prefix+'EndNext" type="checkbox" '+(s.endOffset?'checked':'')+'> Ends next day</label>';
        }
        openDialog('<h2 id="dialogTitle">'+esc((item?name(item.employeeId):'Add shift')+' · '+days[day]+' · '+slots[slot])+'</h2>'+
            '<label>Scheduled employee<select id="employee"><option value="">Choose employee</option>'+options(item?.employeeId)+'</select></label>'+
            '<label>Covering employee<select id="coverEmployee"><option value="">No coverage assigned</option>'+options(item?.coverId)+'</select></label>'+
            '<label><input id="calledOut" type="checkbox" '+(item?.calledOut || item?.coverId?'checked':'')+'> Scheduled employee called out</label>'+
            '<div id="coverFields"><h3>Covering employee’s hours</h3>'+timeFields('cover',coverShift)+'</div>'+
            '<label><input id="adjustHours" type="checkbox"> Adjust hours worked</label>'+
            '<div id="adjustFields"><label>Reason<select id="adjustReason"><option>Late arrival</option><option>Left early</option><option>Other adjustment</option></select></label>'+
            timeFields('adjust',item?.adjustment?.shift || coverShift)+'</div>'+
            '<p id="hoursPreview" role="status" aria-live="polite"></p>'+
            '<details '+(!item?'open':'')+'><summary>Scheduled shift times</summary>'+timeFields('base',shift)+'</details>'+
            '<p id="editError" role="alert"></p><div class="schedule-actions"><button id="saveSlot">Save coverage / shift</button>'+
            (item?'<button id="removeSlot" type="button">Remove shift</button>':'')+'</div>');
        let coverEdited=!!item?.coverShift;
        let lastWorker=item?.coverId || (item?.calledOut?'':item?.employeeId) || '';
        $('adjustHours').checked=!!item?.adjustment && item.adjustment.employeeId===lastWorker;
        $('adjustReason').value=item?.adjustment?.reason || 'Late arrival';
        function readTime(prefix) {
            return {start:$(prefix+'Start').value,end:$(prefix+'End').value,
                startOffset:$(prefix+'StartNext').checked?1:0,endOffset:$(prefix+'EndNext').checked?1:0};
        }
        function syncCover() {
            for(const suffix of ['Start','End']) $('cover'+suffix).value=$('base'+suffix).value;
            for(const suffix of ['StartNext','EndNext']) $('cover'+suffix).checked=$('base'+suffix).checked;
        }
        function update() {
            const employee=$('employee').value;
            let cover=$('coverEmployee').value;
            for(const option of Array.from($('coverEmployee').options || [])) {
                if(option.value) option.disabled=option.value===employee;
            }
            if(cover && cover===employee) {$('coverEmployee').value='';cover='';}
            $('coverFields').hidden=!$('coverEmployee').value;
            $('calledOut').disabled=!!cover;
            if(cover) $('calledOut').checked=true;
            const base=readTime('base'), replacement=readTime('cover');
            const recipient=cover || ($('calledOut').checked?'':employee);
            if(lastWorker && recipient!==lastWorker) $('adjustHours').checked=false;
            lastWorker=recipient;
            $('adjustHours').disabled=!recipient;
            $('adjustHours').disabled=!recipient;
            $('adjustFields').hidden=!recipient || !$('adjustHours').checked;
            const shift=$('adjustHours').checked && recipient?readTime('adjust'):cover?replacement:base;
            if(!recipient || !C.validShift(shift)) { $('hoursPreview').textContent='';return; }
            let total=C.duration(shift);
            for(const s of state.fixedSchedule.days.flat()) {
                if(s.id===item?.id) continue;
                const [id,h]=F.hours(state,s);
                if(id===recipient) total+=h;
            }
            $('hoursPreview').textContent=name(recipient)+' · '+C.format(C.duration(shift))+' h for this shift · '+C.format(total)+' h total';
        }
        $('coverEmployee').onchange=()=>{if(!coverEdited)syncCover();update();};
        $('employee').onchange=$('calledOut').onchange=update;
        $('adjustHours').onchange=()=>{
            if($('adjustHours').checked) {
                const prefix=$('coverEmployee').value?'cover':'base';
                for(const suffix of ['Start','End']) $('adjust'+suffix).value=$(prefix+suffix).value;
                for(const suffix of ['StartNext','EndNext']) $('adjust'+suffix).checked=$(prefix+suffix).checked;
            }
            update();
        };
        for(const suffix of ['Start','End','StartNext','EndNext'])
            $('adjust'+suffix).oninput=$('adjust'+suffix).onchange=update;
        for(const suffix of ['Start','End','StartNext','EndNext']) {
            const base=$('base'+suffix), cover=$('cover'+suffix);
            base.oninput=base.onchange=()=>{if(!coverEdited)syncCover();update();};
            cover.oninput=cover.onchange=()=>{coverEdited=true;update();};
        }
        update();
        $('saveSlot').onclick=()=>{
            const employeeId=$('employee').value,coverId=$('coverEmployee').value;
            const base=readTime('base'),cover=readTime('cover');
            if(!employeeId || !C.validShift(base)) {$('editError').textContent='Choose an employee and valid scheduled times.';return;}
            if(coverId && (coverId===employeeId || !C.validShift(cover))) {
                $('editError').textContent='Choose a different employee and valid covering times.';return;
            }
            const worker=coverId || ($('calledOut').checked?'':employeeId);
            const adjusted=worker && $('adjustHours').checked ? readTime('adjust') : null;
            if(adjusted && !C.validShift(adjusted)) {
                $('editError').textContent='Enter valid adjusted start and end times.';return;
            }
            F.saveSlot(state,day,{id:item?.id || uid(),employeeId,shift:base,
                calledOut:!coverId && $('calledOut').checked,coverId,coverShift:coverId?cover:null,
                adjustment:adjusted?{employeeId:worker,shift:adjusted,reason:$('adjustReason').value}:null});
            save();close();render();
        };
        if(item) $('removeSlot').onclick=()=>{F.removeSlot(state,day,item.id);save();close();render();};
    }
    $('grid').onclick=e=>{
        const b=e.target.closest('[data-day]');if(!b)return;
        const day=Number(b.dataset.day),item=state.fixedSchedule.days[day].find(s=>s.id===b.dataset.id);
        openSlot(day,item?C.shiftSlot(item.shift):Number(b.dataset.slot),item);
        if(item) $('coverEmployee').focus();
    };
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
        const value=F.clipboard(state);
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
    $('holidayHours').onclick=()=>{
        const drafts=Object.fromEntries(F.names.map(n=>[n,F.getHoliday(state,n)]));
        const people=state.employees.filter(e=>e.active);
        let active=F.names[0];
        function collect() {
            const multiplier=$('holidayMultiplier').value.trim();
            if(multiplier!=='' && (!Number.isFinite(Number(multiplier)) || Number(multiplier)<=0)) return false;
            const data={include:$('holidayInclude').checked,multiplier,employees:{}};
            for(let i=0;i<people.length;i++) {
                const hours=$('holidayHours'+i).value.trim(), rate=$('holidayRate'+i).value.trim();
                if((hours!=='' && (!Number.isFinite(Number(hours)) || Number(hours)<0 || Number(hours)>168)) ||
                   (rate!=='' && (!Number.isFinite(Number(rate)) || Number(rate)<0))) return false;
                data.employees[people[i].id]={hours:Number(hours)||0,rate};
            }
            drafts[active]=data;
            return true;
        }
        function draw() {
            const data=drafts[active];
            openDialog('<h2 id="dialogTitle">Holiday hours / pay</h2>'+
                '<label>Holiday<select id="holidayName">'+F.names.map(n=>'<option '+(n===active?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'+
                '<label><input id="holidayInclude" type="checkbox" '+(data.include?'checked':'')+'> Include this holiday in Copy Hours</label>'+
                '<label>Pay multiplier (optional)<input id="holidayMultiplier" type="number" min="0" step="any" placeholder="Enter multiplier" value="'+esc(data.multiplier)+'"></label>'+
                '<p>Enter additional holiday hours for each employee. Hourly rates and the multiplier are optional for pay estimates.</p>'+
                '<div class="schedule-scroll"><table class="schedule-table holiday-table"><thead><tr><th>Employee</th><th>Holiday hours</th><th>Hourly rate</th><th>Holiday pay</th></tr></thead><tbody>'+
                people.map((e,i)=>{
                    const entry=data.employees?.[e.id] || {};
                    return '<tr><th scope="row">'+esc(e.name)+'</th>'+
                        '<td><input id="holidayHours'+i+'" aria-label="'+esc(e.name)+' holiday hours" type="number" min="0" max="168" step="any" value="'+esc(entry.hours || '')+'"></td>'+
                        '<td><input id="holidayRate'+i+'" aria-label="'+esc(e.name)+' hourly rate" type="number" min="0" step="any" placeholder="Optional" value="'+esc(entry.rate ?? '')+'"></td>'+
                        '<td id="holidayPay'+i+'"></td></tr>';
                }).join('')+'</tbody></table></div><p id="holidayError" role="alert"></p>'+
                '<div class="schedule-actions"><button id="saveHoliday">Save holidays</button><button id="clearHoliday">Clear this holiday’s hours</button></div>');
            function preview() {
                for(let i=0;i<people.length;i++) {
                    const h=Number($('holidayHours'+i).value)||0;
                    const pay=F.holidayPay(h,$('holidayRate'+i).value,$('holidayMultiplier').value);
                    $('holidayPay'+i).textContent=pay===null?'—':pay.toLocaleString('en-US',{style:'currency',currency:'USD'});
                }
            }
            $('holidayMultiplier').oninput=preview;
            for(let i=0;i<people.length;i++) $('holidayHours'+i).oninput=$('holidayRate'+i).oninput=preview;
            $('holidayName').onchange=()=>{
                const next=$('holidayName').value;
                if(!collect()) {$('holidayName').value=active;$('holidayError').textContent='Enter valid hours, rates and multiplier.';return;}
                active=next;draw();
            };
            $('clearHoliday').onclick=()=>{
                for(let i=0;i<people.length;i++) $('holidayHours'+i).value='';
                preview();
            };
            $('saveHoliday').onclick=()=>{
                if(!collect()) {$('holidayError').textContent='Enter valid hours, rates and multiplier.';return;}
                for(const n of F.names) F.saveHoliday(state,n,drafts[n]);
                save();close();render();
            };
            preview();
        }
        draw();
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








