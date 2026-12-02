(() => {
    const $ = id => document.getElementById(id);
    const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
    const guideSeenStorageKey = 'syncventoryCashGuideSeenV2';
    let rows = [];
    let lastGuideFocus = null;

    function applySavedTheme() {
        const savedTheme = localStorage.getItem('syncventoryTheme');
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.body.classList.toggle('dark-mode', savedTheme === 'dark' || (!savedTheme && prefersDark));
    }

    applySavedTheme();

    function openGuide() {
        lastGuideFocus = document.activeElement;
        $('app').inert = true;
        $('guideModal').inert = false;
        $('guideModal').hidden = false;
        $('guideBtn').setAttribute('aria-expanded', 'true');
        window.requestAnimationFrame(() => $('guideCloseBtn').focus({ preventScroll: true }));
    }

    function closeGuide() {
        if ($('guideModal').hidden) return;
        $('guideModal').hidden = true;
        $('guideModal').inert = true;
        $('app').inert = false;
        $('guideBtn').setAttribute('aria-expanded', 'false');
        localStorage.setItem(guideSeenStorageKey, 'true');
        if (lastGuideFocus instanceof HTMLElement) {
            lastGuideFocus.focus({ preventScroll: true });
        }
    }

    window.addEventListener('storage', event => {
        if (event.key === 'syncventoryTheme') applySavedTheme();
    });
    $('guideModal').inert = true;
    if (localStorage.getItem(guideSeenStorageKey) !== 'true') openGuide();

    function parseCsv(text) {
        const result = [];
        let row = [], field = '', quoted = false;
        for (let i = 0; i < text.length; i++) {
            const char = text[i];
            if (char === '"') {
                if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
            } else if (char === ',' && !quoted) { row.push(field); field = ''; }
            else if ((char === '\n' || char === '\r') && !quoted) {
                if (char === '\r' && text[i + 1] === '\n') i++;
                row.push(field); if (row.some(value => value.trim())) result.push(row);
                row = []; field = '';
            } else field += char;
        }
        row.push(field); if (row.some(value => value.trim())) result.push(row);
        return result;
    }

    const amount = value => Number(String(value || '').replace(/[$,\s]/g, '')) || 0;
    function dateKey(value) {
        const match = String(value).split(',')[0].trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        return match ? `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}` : '';
    }

    function inferStoreName(fileName = '') {
        const knownStores = ['Tillmans', 'Semmes', 'Airport', 'Saraland', 'Daphne', 'Dville', 'Hillcrest', 'Warehouse'];
        const normalizedFile = fileName.toLowerCase();
        return knownStores.find(store => normalizedFile.includes(store.toLowerCase())) || 'Single Store';
    }

    async function loadFile(file) {
        if (!file) return;
        $('fileError').textContent = '';
        if (!file.name.toLowerCase().endsWith('.csv')) { $('fileError').textContent = 'Please choose a CSV file.'; return; }
        try {
            const data = parseCsv(await file.text());
            const headers = data[0].map(value => value.trim().toLowerCase());
            const at = name => headers.indexOf(name);
            const firstAt = names => names.map(name => at(name)).find(index => index >= 0) ?? -1;
            const locationIndex = firstAt(['location', 'store', 'store name', 'location name']);
            const openedByIndex = at('opened by');
            const closedByIndex = at('closed by');
            const defaultLocation = inferStoreName(file.name);
            const needed = ['id','shift start time','shift end time','closing amount','cash expected'];
            const missing = needed.filter(name => at(name) < 0);
            if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}`);
            rows = data.slice(1).filter(line => line.some(value => value.trim())).map(line => {
                const expected = amount(line[at('cash expected')]);
                const closing = amount(line[at('closing amount')]);
                const end = String(line[at('shift end time')] || '').trim();
                return {
                    id: String(line[at('id')] || '—').trim(),
                    location: String(line[at('location')] || 'Unknown').trim(),
                    start: String(line[at('shift start time')] || '—').trim(),
                    end,
                    expected,
                    closing,
                    variance: closing - expected,
                    isOpen: /^open(?:ed)?$/i.test(end)
                };
            });
            const shiftLines = data.slice(1).filter(line => line.some(value => value.trim()));
            rows.forEach((row, index) => {
                const line = shiftLines[index] || [];
                row.location = locationIndex === -1 ? defaultLocation : (String(line[locationIndex] || '').trim() || defaultLocation);
                row.openedBy = openedByIndex === -1 ? '' : String(line[openedByIndex] || '').trim();
                row.closedBy = closedByIndex === -1 ? '' : String(line[closedByIndex] || '').trim();
            });
            $('fileName').textContent = file.name;
            $('fileMeta').textContent = `${rows.length} shifts loaded`;
            $('emptyState').hidden = true; $('dashboard').hidden = false; $('exportBtn').hidden = false;
            const stores = [...new Set(rows.map(row => row.location))].sort();
            $('storeFilter').innerHTML = '<option value="all">All stores</option>' + stores.map(store => `<option value="${escapeHtml(store)}">${escapeHtml(store)}</option>`).join('');
            $('dateFrom').value = ''; $('dateTo').value = ''; $('searchInput').value = ''; $('statusFilter').value = 'all';
            render();
        } catch (error) { $('fileError').textContent = error.message || 'This CSV could not be read.'; }
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    }

    function scopeRows() {
        const store = $('storeFilter').value, from = $('dateFrom').value, to = $('dateTo').value;
        return rows.filter(row => {
            const date = dateKey(row.start);
            return (store === 'all' || row.location === store) && (!from || !date || date >= from) && (!to || !date || date <= to);
        });
    }

    function render() {
        const scoped = scopeRows();
        const closed = scoped.filter(row => !row.isOpen);
        const totals = closed.reduce((sum,row) => {
            sum.expected += row.expected; sum.closing += row.closing; sum.net += row.variance;
            if (row.variance < 0) sum.short += Math.abs(row.variance);
            if (row.variance > 0) sum.over += row.variance;
            return sum;
        }, {expected:0,closing:0,short:0,over:0,net:0});
        $('totalExpected').textContent = money.format(totals.expected);
        $('totalClosing').textContent = money.format(totals.closing);
        $('totalShort').textContent = money.format(totals.short);
        $('totalOver').textContent = money.format(totals.over);
        $('totalNet').textContent = `${totals.net > 0 ? '+' : totals.net < 0 ? '−' : ''}${money.format(Math.abs(totals.net))}`;
        const shortCount = closed.filter(row => row.variance < -.004).length;
        const overCount = closed.filter(row => row.variance > .004).length;
        $('completedCount').textContent = `${closed.length} completed shift${closed.length === 1 ? '' : 's'}`;
        $('shortCount').textContent = `${shortCount} short shift${shortCount === 1 ? '' : 's'}`;
        $('overCount').textContent = `${overCount} over shift${overCount === 1 ? '' : 's'}`;
        $('netCard').classList.toggle('negative', totals.net < 0); $('netCard').classList.toggle('positive', totals.net >= 0);
        const query = $('searchInput').value.toLowerCase().trim(), status = $('statusFilter').value;
        const visible = scoped.filter(row => {
            const searchMatch = !query || `${row.id} ${row.location} ${row.openedBy} ${row.closedBy} ${row.start}`.toLowerCase().includes(query);
            const statusMatch = status === 'all' || (status === 'short' && !row.isOpen && row.variance < -.004) || (status === 'over' && !row.isOpen && row.variance > .004) || (status === 'even' && !row.isOpen && Math.abs(row.variance) <= .004);
            return searchMatch && statusMatch;
        });
        $('reportBody').innerHTML = visible.map(row => {
            const state = row.isOpen ? 'open' : row.variance < -.004 ? 'short' : row.variance > .004 ? 'over' : 'even';
            const label = state[0].toUpperCase() + state.slice(1);
            const variance = row.isOpen ? 'Pending' : `${row.variance > 0 ? '+' : row.variance < 0 ? '−' : ''}${money.format(Math.abs(row.variance))}`;
            const openedBy = row.openedBy || 'Not listed';
            const closedBy = row.closedBy || (row.isOpen ? 'Open shift' : 'Not listed');
            return `<tr><td><strong>#${escapeHtml(row.id)}</strong><span class="sub">${escapeHtml(row.start)}</span></td><td>${escapeHtml(row.location)}</td><td class="people-cell"><strong>Opened by</strong><span>${escapeHtml(openedBy)}</span><strong>Closed by</strong><span>${escapeHtml(closedBy)}</span></td><td>${money.format(row.expected)}</td><td>${row.isOpen ? '—' : money.format(row.closing)}</td><td class="variance-${state}">${variance}</td><td><span class="pill ${state}">${label}</span></td></tr>`;
        }).join('');
        $('noResults').hidden = visible.length > 0;
    }

    function exportCsv() {
        const lines = [['ID','Location','Opened by','Closed by','Shift start','Shift end','Cash expected','Closing amount','Short/Over','Status'], ...scopeRows().map(row => [row.id,row.location,row.openedBy,row.closedBy,row.start,row.end,row.expected.toFixed(2),row.closing.toFixed(2),row.isOpen?'':row.variance.toFixed(2),row.isOpen?'Open':row.variance<-.004?'Short':row.variance>.004?'Over':'Even'])];
        const csv = lines.map(line => line.map(value => `"${String(value).replace(/"/g,'""')}"`).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv],{type:'text/csv'})), link = document.createElement('a');
        link.href = url; link.download = 'syncventory-cash-reconciliation.csv'; link.click(); URL.revokeObjectURL(url);
    }

    $('fileInput').addEventListener('change', event => loadFile(event.target.files[0]));
    ['storeFilter','dateFrom','dateTo','statusFilter'].forEach(id => $(id).addEventListener('change', render));
    $('searchInput').addEventListener('input', render);
    $('exportBtn').addEventListener('click', exportCsv);
    $('guideBtn').addEventListener('click', openGuide);
    $('guideCloseBtn').addEventListener('click', closeGuide);
    $('guideDoneBtn').addEventListener('click', closeGuide);
    $('guideModal').addEventListener('click', event => {
        if (event.target === $('guideModal')) closeGuide();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !$('guideModal').hidden) closeGuide();
    });
    document.addEventListener('dragover', event => { event.preventDefault(); $('dropOverlay').hidden = false; $('dropArea').classList.add('is-dragging'); });
    document.addEventListener('dragleave', event => { if (!event.relatedTarget) { $('dropOverlay').hidden = true; $('dropArea').classList.remove('is-dragging'); } });
    document.addEventListener('drop', event => { event.preventDefault(); $('dropOverlay').hidden = true; $('dropArea').classList.remove('is-dragging'); loadFile(event.dataTransfer.files[0]); });

    if ('serviceWorker' in navigator && window.isSecureContext) {
        navigator.serviceWorker.register('service-worker.js').catch(error => {
            console.warn('Syncventory service worker registration failed.', error);
        });
    }
})();
