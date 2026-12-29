function parseCSV(text) {
    const rows = [];
    let current = '';
    let row = [];
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const next = text[i + 1];

        if (char === '"') {
            if (inQuotes && next === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            row.push(current);
            current = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (current.length > 0 || row.length > 0) {
                row.push(current);
                rows.push(row);
                row = [];
                current = '';
            }
            if (char === '\r' && next === '\n') {
                i++;
            }
        } else {
            current += char;
        }
    }
    if (current.length > 0 || row.length > 0) {
        row.push(current);
        rows.push(row);
    }
    return rows.filter(r => r.length && !(r.length === 1 && r[0].trim() === ''));
}

function getOrdinalSuffix(day) {
    const lastTwo = day % 100;
    if (lastTwo >= 11 && lastTwo <= 13) {
        return 'th';
    }

    switch (day % 10) {
        case 1:
            return 'st';
        case 2:
            return 'nd';
        case 3:
            return 'rd';
        default:
            return 'th';
    }
}

function formatMonthDayWithOrdinal(date) {
    const month = date.toLocaleString('en-US', { month: 'long' });
    const day = date.getDate();
    return `${month} ${day}${getOrdinalSuffix(day)}`;
}

function getWeekRangeText(date = new Date()) {
    const endDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const daysSinceMonday = (endDate.getDay() + 6) % 7;
    const startDate = new Date(endDate);
    startDate.setDate(endDate.getDate() - daysSinceMonday);

    const startText = formatMonthDayWithOrdinal(startDate);
    const endText = formatMonthDayWithOrdinal(endDate);
    return `${startText} - ${endText}`;
}

function getNegativeStockReportTitle(date = new Date()) {
    return `Negative Stock Report ${getWeekRangeText(date)}`;
}

function findNegativeRowsFilteringColumns(rows, options = {}) {
    if (!rows.length) {
        return buildEmptyReport();
    }

    const includeSurplus = Boolean(options.includeSurplus);
    const surplusThreshold = Number.isFinite(options.surplusThreshold) ? options.surplusThreshold : 50;
    const rawHeaders = rows[0].map(h => (h || '').trim());
    const dataRows = rows.slice(1);

    const structure = getReportStructure(rawHeaders);
    const negativeRows = [];
    const negativeIndexesByRow = [];
    const surplusIndexesByRow = [];
    const totalRows = dataRows.length;
    let negativeRowCount = 0;
    let surplusRowCount = 0;

    dataRows.forEach(cols => {
        let hasNegative = false;
        let hasSurplus = false;
        const negativeOriginalIdx = new Set();
        const surplusOriginalIdx = new Set();

        const colsToCheck = structure.qtyColumns.length ? structure.qtyColumns : structure.keepIndexes;

        colsToCheck.forEach(idx => {
            const numeric = parseNumber(cols[idx]);
            if (numeric !== null && numeric < 0) {
                hasNegative = true;
                negativeOriginalIdx.add(idx);
            }
            if (includeSurplus && numeric !== null && structure.qtyColumns.includes(idx) && numeric >= surplusThreshold) {
                hasSurplus = true;
                surplusOriginalIdx.add(idx);
            }
        });

        if (hasNegative) {
            negativeRowCount++;
        }
        if (hasSurplus) {
            surplusRowCount++;
        }

        if (hasNegative || hasSurplus) {
            negativeRows.push(buildKeptRow(cols, structure.keepIndexes));
            negativeIndexesByRow.push(buildNegativeKeptIndexes(structure.keepIndexes, negativeOriginalIdx));
            surplusIndexesByRow.push(buildMarkedKeptIndexes(structure.keepIndexes, surplusOriginalIdx));
        }
    });

    return {
        headers: structure.keptHeaders,
        negativeRows,
        negativeIndexesByRow,
        surplusIndexesByRow,
        totalRows,
        negativeRowCount,
        surplusRowCount,
        surplusEnabled: includeSurplus,
        surplusThreshold,
        productNameIndex: structure.productNameIndex,
        categoryIndex: structure.categoryIndex,
        categoryHeader: structure.categoryHeader,
        quantityIndex: structure.quantityIndex,
        mode: 'negative'
    };
}

function findAllRowsByCategory(rows) {
    if (!rows.length) {
        return buildEmptyReport();
    }

    const rawHeaders = rows[0].map(h => (h || '').trim());
    const dataRows = rows.slice(1);
    const structure = getReportStructure(rawHeaders);
    const itemRows = [];
    const negativeIndexesByRow = [];
    const surplusIndexesByRow = [];

    dataRows.forEach(cols => {
        if (cols.every(col => String(col || '').trim() === '')) {
            return;
        }

        const negativeOriginalIdx = new Set();
        structure.qtyColumns.forEach(idx => {
            const numeric = parseNumber(cols[idx]);
            if (numeric !== null && numeric < 0) {
                negativeOriginalIdx.add(idx);
            }
        });

        itemRows.push(buildKeptRow(cols, structure.keepIndexes));
        negativeIndexesByRow.push(buildNegativeKeptIndexes(structure.keepIndexes, negativeOriginalIdx));
        surplusIndexesByRow.push(new Set());
    });

    return {
        headers: structure.keptHeaders,
        negativeRows: itemRows,
        negativeIndexesByRow,
        surplusIndexesByRow,
        totalRows: dataRows.length,
        negativeRowCount: negativeIndexesByRow.filter(indexes => indexes.size > 0).length,
        surplusRowCount: 0,
        surplusEnabled: false,
        surplusThreshold: 0,
        productNameIndex: structure.productNameIndex,
        categoryIndex: structure.categoryIndex,
        categoryHeader: structure.categoryHeader,
        quantityIndex: structure.quantityIndex,
        mode: 'allByCategory'
    };
}

function buildEmptyReport() {
    return {
        headers: [],
        negativeRows: [],
        negativeIndexesByRow: [],
        surplusIndexesByRow: [],
        totalRows: 0,
        negativeRowCount: 0,
        surplusRowCount: 0,
        surplusEnabled: false,
        surplusThreshold: 0,
        productNameIndex: -1,
        categoryIndex: -1,
        categoryHeader: '',
        quantityIndex: -1,
        mode: 'negative'
    };
}

function getReportStructure(rawHeaders) {
    const excluded = new Set(['price', 'cost', 'vendor']);
    const keepIndexes = [];
    const keptHeaders = [];

    rawHeaders.forEach((h, idx) => {
        if (!excluded.has(h.trim().toLowerCase())) {
            keepIndexes.push(idx);
            keptHeaders.push(rawHeaders[idx]);
        }
    });

    // Find the "Product name" column index among kept headers (case-insensitive)
    let productNameIndex = -1;
    let categoryIndex = -1;
    let quantityIndex = -1;
    const categoryNames = new Set(['category', 'categories', 'department', 'dept', 'class', 'group', 'type']);
    const productNames = new Set(['product name', 'product', 'item name', 'item', 'name']);
    const qtyNames = new Set(['qty', 'quantity', 'on hand', 'onhand']);

    keptHeaders.forEach((h, idx) => {
        const normalizedHeader = (h || '').trim().toLowerCase();
        if (productNameIndex === -1 && productNames.has(normalizedHeader)) {
            productNameIndex = idx;
        }
        if (categoryIndex === -1 && categoryNames.has(normalizedHeader)) {
            categoryIndex = idx;
        }
        if (quantityIndex === -1 && qtyNames.has(normalizedHeader)) {
            quantityIndex = idx;
        }
    });

    const qtyColumns = [];
    rawHeaders.forEach((h, idx) => {
        if (qtyNames.has(h.trim().toLowerCase())) {
            qtyColumns.push(idx);
        }
    });

    return {
        keepIndexes,
        keptHeaders,
        qtyColumns,
        productNameIndex,
        quantityIndex,
        categoryIndex,
        categoryHeader: categoryIndex === -1 ? '' : keptHeaders[categoryIndex]
    };
}

function buildKeptRow(cols, keepIndexes) {
    return keepIndexes.map(origIdx => cols[origIdx] ?? '');
}

function buildNegativeKeptIndexes(keepIndexes, negativeOriginalIdx) {
    return buildMarkedKeptIndexes(keepIndexes, negativeOriginalIdx);
}

function buildMarkedKeptIndexes(keepIndexes, originalIndexes) {
    const markedIndexes = new Set();
    keepIndexes.forEach((origIdx, keptIdx) => {
        if (originalIndexes.has(origIdx)) {
            markedIndexes.add(keptIdx);
        }
    });
    return markedIndexes;
}

function parseNumber(value) {
    const raw = String(value ?? '').trim();
    if (!raw) {
        return null;
    }

    const cleaned = raw
        .replace(/\$/g, '')
        .replace(/,/g, '')
        .replace(/\s+/g, '');

    const accountingNegative = /^\(\d+(\.\d+)?\)$/.test(cleaned);
    const normalized = accountingNegative ? `-${cleaned.slice(1, -1)}` : cleaned;

    if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
        return null;
    }

    return Number(normalized);
}

function attachCopyHandler(td, text, copyNotice) {
    td.addEventListener('click', () => {
        const value = text != null ? String(text) : '';
        if (!value) {
            return;
        }

        function showMessage(msg) {
            if (!copyNotice) return;
            copyNotice.textContent = msg;
            setTimeout(() => {
                if (copyNotice.textContent === msg) {
                    copyNotice.textContent = '';
                }
            }, 1500);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(value)
                .then(() => showMessage(`Copied "${value}" to clipboard`))
                .catch(() => showMessage('Could not copy to clipboard'));
        } else {
            const temp = document.createElement('textarea');
            temp.value = value;
            document.body.appendChild(temp);
            temp.select();
            try {
                document.execCommand('copy');
                showMessage(`Copied "${value}" to clipboard`);
            } catch (e) {
                showMessage('Could not copy to clipboard');
            }
            document.body.removeChild(temp);
        }
    });
}

function buildTable(headers, rows, negativeIndexesByRow, copyNotice, productNameIndex, surplusIndexesByRow = []) {
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');

    const barcodeIndexes = headers.map((h, i) => InventoryBarcodes.isBarcodeHeader(h) ? i : -1).filter(i => i !== -1);
    const firstBarcode = barcodeIndexes[0];
    const isIdentifier = i => InventoryBarcodes.isIdentifierHeader(headers[i]);
    const isCategory = i => /^(?:category|categories|department|dept|class|group|type)$/i.test(String(headers[i] || '').trim());
    headers.forEach((h, i) => {
        if (isIdentifier(i) || (barcodeIndexes.includes(i) && i !== firstBarcode)) return;
        const th = document.createElement('th');
        th.textContent = i === firstBarcode ? 'Barcode' : (h || '');
        if (i === firstBarcode) th.classList.add('inventory-barcode-col');
        if (isCategory(i)) th.classList.add('inventory-category-col');
        headerRow.appendChild(th);
    });
    const recountHeader = document.createElement('th');
    recountHeader.textContent = 'Recount';
    recountHeader.className = 'recount-col';
    headerRow.appendChild(recountHeader);
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    rows.forEach((cols, rowIndex) => {
        const tr = document.createElement('tr');
        cols.forEach((val, colIndex) => {
            if (isIdentifier(colIndex) || (barcodeIndexes.includes(colIndex) && colIndex !== firstBarcode)) return;
            const td = document.createElement('td');
            if (isCategory(colIndex)) td.classList.add('inventory-category-col');
            if (colIndex === firstBarcode) {
                td.classList.add('inventory-barcode-cell');
                InventoryBarcodes.values(cols, barcodeIndexes).forEach(value => {
                    td.appendChild(InventoryBarcodes.element(value, document));
                });
            } else {
                td.textContent = val;
            }

            if (negativeIndexesByRow[rowIndex] && negativeIndexesByRow[rowIndex].has(colIndex)) {
                td.classList.add('negative');
            }
            if (surplusIndexesByRow[rowIndex] && surplusIndexesByRow[rowIndex].has(colIndex)) {
                td.classList.add('surplus');
            }

            if (colIndex === productNameIndex && productNameIndex !== -1) {
                td.classList.add('clickable-name');
                attachCopyHandler(td, val, copyNotice);
            }

            tr.appendChild(td);
        });

        const recountTd = document.createElement('td');
        recountTd.className = 'recount-cell';
        const recountBox = document.createElement('span');
        recountBox.className = 'recount-box';
        recountBox.setAttribute('aria-label', 'Blank recount space');
        recountTd.appendChild(recountBox);
        tr.appendChild(recountTd);

        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
}

function rowMatchesSearch(cols, searchTerm) {
    if (!searchTerm) {
        return true;
    }

    const normalizedSearch = searchTerm.toLowerCase();
    return cols.some(value => String(value || '').toLowerCase().includes(normalizedSearch));
}

function getFilteredRows(report, selectedCategory, searchTerm) {
    const rows = [];
    const negativeIndexesByRow = [];
    const surplusIndexesByRow = [];
    const shouldFilterCategory = report.mode === 'allByCategory' && report.categoryIndex !== -1 && selectedCategory !== '__all__';

    report.negativeRows.forEach((cols, rowIndex) => {
        const category = report.categoryIndex === -1 ? '' : (cols[report.categoryIndex] || '').trim() || 'Uncategorized';
        if (shouldFilterCategory && category !== selectedCategory) {
            return;
        }
        if (!rowMatchesSearch(cols, searchTerm)) {
            return;
        }

        rows.push(cols);
        negativeIndexesByRow.push(report.negativeIndexesByRow[rowIndex]);
        surplusIndexesByRow.push(report.surplusIndexesByRow ? report.surplusIndexesByRow[rowIndex] : new Set());
    });

    return { rows, negativeIndexesByRow, surplusIndexesByRow };
}

function renderTable(container, report, copyNotice, selectedCategory, searchTerm) {
    const { headers, productNameIndex, categoryIndex, categoryHeader, mode } = report;
    const filtered = getFilteredRows(report, selectedCategory, searchTerm);
    const rows = filtered.rows;
    const negativeIndexesByRow = filtered.negativeIndexesByRow;
    const surplusIndexesByRow = filtered.surplusIndexesByRow;

    container.innerHTML = '';
    if (!rows.length) {
        container.innerHTML = '<p class="empty-state">No items match this view.</p>';
        return;
    }

    let visibleRows = rows;
    let visibleNegativeIndexesByRow = negativeIndexesByRow;
    let visibleSurplusIndexesByRow = surplusIndexesByRow;
    const shouldGroupByCategory = mode === 'allByCategory' && categoryIndex !== -1;

    if (!visibleRows.length) {
        container.innerHTML = '<p class="empty-state">No items match this view.</p>';
        return;
    }

    if (!shouldGroupByCategory) {
        container.appendChild(buildTable(headers, visibleRows, visibleNegativeIndexesByRow, copyNotice, productNameIndex, visibleSurplusIndexesByRow));
        return;
    }

    const groupedRows = new Map();

    visibleRows.forEach((cols, rowIndex) => {
        const category = (cols[categoryIndex] || '').trim() || 'Uncategorized';
        if (!groupedRows.has(category)) {
            groupedRows.set(category, { rows: [], negativeIndexesByRow: [], surplusIndexesByRow: [] });
        }
        groupedRows.get(category).rows.push(cols);
        groupedRows.get(category).negativeIndexesByRow.push(visibleNegativeIndexesByRow[rowIndex]);
        groupedRows.get(category).surplusIndexesByRow.push(visibleSurplusIndexesByRow[rowIndex]);
    });

    const categorySummary = document.createElement('div');
    categorySummary.className = 'category-summary';
    categorySummary.textContent = `Grouped by ${categoryHeader}: ${groupedRows.size} categor${groupedRows.size === 1 ? 'y' : 'ies'}`;
    container.appendChild(categorySummary);

    Array.from(groupedRows.entries())
        .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
        .forEach(([category, group]) => {
            const section = document.createElement('section');
            section.className = 'category-group';

            const title = document.createElement('h3');
            title.textContent = category;

            const count = document.createElement('span');
            count.textContent = `${group.rows.length} item${group.rows.length === 1 ? '' : 's'}`;
            title.appendChild(count);

            section.appendChild(title);
            section.appendChild(buildTable(headers, group.rows, group.negativeIndexesByRow, copyNotice, productNameIndex, group.surplusIndexesByRow));
            container.appendChild(section);
        });
}

function setupNegativeNotes(input, clearButton, status, browser) {
    const key = 'negativeReportManagerNotes';
    const hint = status.textContent;
    function display(value) {
        input.value = value ?? '';
        clearButton.disabled = !input.value;
    }

    function save() {
        clearButton.disabled = !input.value;
        try {
            if (input.value) browser.localStorage.setItem(key, input.value);
            else browser.localStorage.removeItem(key);
            status.textContent = hint;
        } catch {
            status.textContent = input.value
                ? 'Browser storage unavailable. Notes will only last until you reload.'
                : 'Cleared on screen. Browser storage could not be updated.';
        }
    }

    try {
        display(browser.localStorage.getItem(key));
    } catch {
        status.textContent = 'Browser storage unavailable. Notes will only last until you reload.';
    }
    input.addEventListener('input', save);
    clearButton.addEventListener('click', () => {
        display('');
        save();
        input.focus();
    });
    browser.addEventListener('storage', event => {
        if (event.key === key || event.key === null) display(event.newValue);
    });
}

document.addEventListener('DOMContentLoaded', () => {
    const discordWebhookStorageKey = 'negativeReportDiscordWebhooks';
    const storeStorageKey = 'negativeReportStores';
    const themeStorageKey = 'syncventoryTheme';
    const orderProgressStorageKey = 'syncventoryOrderHelperProgress';
    const orderProgressListStorageKey = 'syncventoryOrderHelperProgressList';
    const orderProgressDbName = 'syncventoryOrderHelperSaves';
    const orderProgressDbStore = 'orders';
    const warehouseProgressListStorageKey = 'syncventoryWarehouseOrderProgressList';
    const orderVendorStorageKey = 'syncventoryOrderHelperVendors';
    const packagedSettingsVersionKey = 'syncventoryPackagedSettingsVersion';
    const maxSavedOrderHelpers = 50;
    const packagedSettings = window.SyncventorySettings || {};
    const storeInput = document.getElementById('storeName');
    const storeShortcuts = document.querySelector('.store-shortcuts');
    const defaultStoreNames = Array.from(new Set(Array.from(document.querySelectorAll('.store-btn')).map(button => button.dataset.store).filter(Boolean)));
    importPackagedSettings();
    let storeButtons = [];
    let storeNames = loadStoreNames(defaultStoreNames);
    const discordStoreSelect = document.getElementById('discordStoreSelect');
    const discordWebhookInput = document.getElementById('discordWebhookInput');
    const discordStoreStatus = document.getElementById('discordStoreStatus');
    const storeManagerInput = document.getElementById('storeManagerInput');
    const storeManagerList = document.getElementById('storeManagerList');
    const addStoreBtn = document.getElementById('addStoreBtn');
    const saveDiscordBtn = document.getElementById('saveDiscordBtn');
    const testDiscordBtn = document.getElementById('testDiscordBtn');
    const notifyStoreSelect = document.getElementById('notifyStoreSelect');
    const notifyPickupBtn = document.getElementById('notifyPickupBtn');
    const checkServerBtn = document.getElementById('checkServerBtn');
    const restartServerBtn = document.getElementById('restartServerBtn');
    const serverStatusText = document.getElementById('serverStatusText');
    const exportSettingsBtn = document.getElementById('exportSettingsBtn');
    const importSettingsBtn = document.getElementById('importSettingsBtn');
    const importSettingsInput = document.getElementById('importSettingsInput');
    const settingsBackupStatus = document.getElementById('settingsBackupStatus');
    const modeButtons = Array.from(document.querySelectorAll('.mode-btn[data-mode]'));
    const appShell = document.getElementById('mainContent');
    const mainTitle = document.getElementById('mainTitle');
    const workspaceHome = document.getElementById('workspaceHome');
    const workspaceDescription = document.getElementById('workspaceDescription');
    const menuToggle = document.getElementById('menuToggle');
    const menuClose = document.getElementById('menuClose');
    const sideMenu = document.getElementById('sideMenu');
    const sideOverlay = document.getElementById('sideOverlay');
    const landingOverlay = document.getElementById('landingOverlay');
    const landingToolButtons = Array.from(document.querySelectorAll('.landing-tool-card[data-mode]'));
    const confirmDialog = document.getElementById('confirmDialog');
    const confirmDialogTitle = document.getElementById('confirmDialogTitle');
    const confirmDialogMessage = document.getElementById('confirmDialogMessage');
    const confirmDialogOk = document.getElementById('confirmDialogOk');
    const confirmDialogCancel = document.getElementById('confirmDialogCancel');
    const themeToggle = document.getElementById('themeToggle');
    const themeToggleText = document.getElementById('themeToggleText');

    sideMenu.inert = true;
    const categoryFilter = document.getElementById('categoryFilter');
    const searchInput = document.getElementById('searchInput');
    const reportControlTools = document.getElementById('reportControlTools');
    const categoryFilterField = categoryFilter.closest('.field');
    const searchField = searchInput.closest('.field');
    const controlsPanel = document.querySelector('.controls');
    const fileInput = document.getElementById('csvFile');
    const dropArea = document.getElementById('dropArea');
    const uploaderText = document.getElementById('uploaderText');
    const reportButtons = document.querySelector('.buttons');
    const printBtn = document.getElementById('printBtn');
    const sendDiscordBtn = document.getElementById('sendDiscordBtn');
    const clearBtn = document.getElementById('clearBtn');
    const tableContainer = document.getElementById('tableContainer');
    const summary = document.getElementById('summary');
    const reportContext = document.getElementById('reportContext');
    const reportStore = document.getElementById('reportStore');
    const reportMeta = document.getElementById('reportMeta');
    const generatedDate = document.getElementById('generatedDate');
    const printReportTitle = document.getElementById('printReportTitle');
    const printStoreName = document.getElementById('printStoreName');
    const printGeneratedDate = document.getElementById('printGeneratedDate');
    const copyNotice = document.getElementById('copyNotice');
    const orderHelperPanel = document.getElementById('orderHelperPanel');
    const transferHelperPanel = document.getElementById('transferHelperPanel');
    const transferFromStore = document.getElementById('transferFromStore');
    const transferToStore = document.getElementById('transferToStore');
    const transferSearchInput = document.getElementById('transferSearchInput');
    const transferCategoryFilter = document.getElementById('transferCategoryFilter');
    const transferTotalProducts = document.getElementById('transferTotalProducts');
    const transferAvailableProducts = document.getElementById('transferAvailableProducts');
    const transferSelectedItems = document.getElementById('transferSelectedItems');
    const transferTotalUnits = document.getElementById('transferTotalUnits');
    const transferStatusText = document.getElementById('transferStatusText');
    const exportTransferCsvBtn = document.getElementById('exportTransferCsvBtn');
    const transferPrintBtn = document.getElementById('transferPrintBtn');
    const transferSendBtn = document.getElementById('transferSendBtn');
    const transferClearBtn = document.getElementById('transferClearBtn');
    const transferFullInvFile = document.getElementById('transferFullInvFile');
    const transferLowStockFile = document.getElementById('transferLowStockFile');
    const transferFullInvStatus = document.getElementById('transferFullInvStatus');
    const transferLowStockStatus = document.getElementById('transferLowStockStatus');
    const warehouseOrderPanel = document.getElementById('warehouseOrderPanel');
    const warehouseSearchInput = document.getElementById('warehouseSearchInput');
    const warehouseCategoryFilter = document.getElementById('warehouseCategoryFilter');
    const warehouseVendorInput = document.getElementById('warehouseVendorInput');
    const warehouseInvoiceInput = document.getElementById('warehouseInvoiceInput');
    const warehouseInvoiceNote = document.getElementById('warehouseInvoiceNote');
    const warehouseShowSales7 = document.getElementById('warehouseShowSales7');
    const warehouseShowSales30 = document.getElementById('warehouseShowSales30');
    const warehouseTransferOnly = document.getElementById('warehouseTransferOnly');
    const warehouseStoreToggles = document.getElementById('warehouseStoreToggles');
    const warehouseFullInvFile = document.getElementById('warehouseFullInvFile');
    const warehouseLowStockFile = document.getElementById('warehouseLowStockFile');
    const warehouseFullInvStatus = document.getElementById('warehouseFullInvStatus');
    const warehouseLowStockStatus = document.getElementById('warehouseLowStockStatus');
    const warehouseTotalProducts = document.getElementById('warehouseTotalProducts');
    const warehouseMatchedProducts = document.getElementById('warehouseMatchedProducts');
    const warehouseOrderedItems = document.getElementById('warehouseOrderedItems');
    const warehouseTotalUnits = document.getElementById('warehouseTotalUnits');
    const warehouseStatusText = document.getElementById('warehouseStatusText');
    const warehousePrintBtn = document.getElementById('warehousePrintBtn');
    const warehouseDiscordBtn = document.getElementById('warehouseDiscordBtn');
    const warehouseClearBtn = document.getElementById('warehouseClearBtn');
    const saveWarehouseProgressBtn = document.getElementById('saveWarehouseProgressBtn');
    const restoreWarehouseProgressBtn = document.getElementById('restoreWarehouseProgressBtn');
    const clearWarehouseProgressBtn = document.getElementById('clearWarehouseProgressBtn');
    const warehouseSaveLabelInput = document.getElementById('warehouseSaveLabelInput');
    const savedWarehouseSelect = document.getElementById('savedWarehouseSelect');
    const warehouseSaveStatus = document.getElementById('warehouseSaveStatus');
    
    
    
    
    
    
    
    
    
    
    const orderSalesMultiplier = document.getElementById('orderSalesMultiplier');
    const orderSafetyStock = document.getElementById('orderSafetyStock');
    const orderCasePack = document.getElementById('orderCasePack');
    const orderShowSales60 = document.getElementById('orderShowSales60');
    const orderShowSales90 = document.getElementById('orderShowSales90');
    const orderOnlySold30 = document.getElementById('orderOnlySold30');
    const orderSourceInput = document.getElementById('orderSourceInput');
    const newOrderVendorInput = document.getElementById('newOrderVendorInput');
    const addOrderVendorBtn = document.getElementById('addOrderVendorBtn');
    const orderVendorStatus = document.getElementById('orderVendorStatus');
    const orderInvoiceInput = document.getElementById('orderInvoiceInput');
    const orderShowMode = document.getElementById('orderShowMode');
    const orderVendorFilter = document.getElementById('orderVendorFilter');
    const orderVendorSuggestions = document.getElementById('orderVendorSuggestions');
    const orderSearchInput = document.getElementById('orderSearchInput');
    const orderProductSort = document.getElementById('orderProductSort');
    const orderTotalProducts = document.getElementById('orderTotalProducts');
    const orderItemsCount = document.getElementById('orderItemsCount');
    const orderTotalUnits = document.getElementById('orderTotalUnits');
    const orderVendorCount = document.getElementById('orderVendorCount');
    const orderStatusText = document.getElementById('orderStatusText');
    const downloadOrderCsvBtn = document.getElementById('downloadOrderCsvBtn');
    const downloadOrderReviewCsvBtn = document.getElementById('downloadOrderReviewCsvBtn');
    const addNewProductBtn = document.getElementById('addNewProductBtn');
    const saveOrderProgressBtn = document.getElementById('saveOrderProgressBtn');
    const restoreOrderProgressBtn = document.getElementById('restoreOrderProgressBtn');
    const clearOrderProgressBtn = document.getElementById('clearOrderProgressBtn');
    const orderSaveLabelInput = document.getElementById('orderSaveLabelInput');
    const savedOrderSelect = document.getElementById('savedOrderSelect');
    const orderSaveStatus = document.getElementById('orderSaveStatus');
    const newProductPanel = document.getElementById('newProductPanel');
    const newProductNameInput = document.getElementById('newProductNameInput');
    const newProductCategorySelect = document.getElementById('newProductCategorySelect');
    const newProductPriceInput = document.getElementById('newProductPriceInput');
    const newProductCostInput = document.getElementById('newProductCostInput');
    const newProductQtyInput = document.getElementById('newProductQtyInput');
    const saveNewProductBtn = document.getElementById('saveNewProductBtn');
    const cancelNewProductBtn = document.getElementById('cancelNewProductBtn');
    const surplusControlsWrap = document.getElementById('surplusControlsWrap');
    const surplusToggle = document.getElementById('surplusToggle');
    const surplusThreshold = document.getElementById('surplusThreshold');
    const negativeGuideWrap = document.getElementById('negativeGuideWrap');
    const negativeGuideToggle = document.getElementById('negativeGuideToggle');
    const negativeGuideTooltip = document.getElementById('negativeGuideTooltip');
    const orderGuideToggle = document.getElementById('orderGuideToggle');
    const orderGuideTooltip = document.getElementById('orderGuideTooltip');
    const reportManagerNotesInput = document.getElementById('reportManagerNotesInput');
    const fullManagerNotesInput = document.getElementById('fullManagerNotesInput');
    setupNegativeNotes(reportManagerNotesInput, document.getElementById('clearNegativeNotes'),
        document.getElementById('negativeNotesStatus'), window);
    const orderManagerNotesInput = document.getElementById('orderManagerNotesInput');
    const transferManagerNotesInput = document.getElementById('transferManagerNotesInput');
    const warehouseManagerNotesInput = document.getElementById('warehouseManagerNotesInput');
    const orderInputs = [orderSalesMultiplier, orderSafetyStock, orderCasePack, orderShowSales60, orderShowSales90, orderOnlySold30, orderSourceInput, orderInvoiceInput, orderShowMode, orderVendorFilter, orderSearchInput, orderProductSort];
    const orderCalculationInputs = new Set([orderSalesMultiplier, orderSafetyStock, orderCasePack]);
    const defaultOrderVendorNames = Array.from(new Set(Array.from(orderSourceInput.options).map(option => option.value).filter(Boolean)));
    let customOrderVendors = loadCustomOrderVendors();
    

    let currentFile = null;
    const csvFilesByTool = {
        inventory: null,
        orderHelper: null
    };
    let lastReport = null;
    let orderRawRows = [];
    let orderCalculatedRows = [];
    let customOrderRows = [];
    let orderQtyOverrides = new Map();
    let orderVendorOverrides = new Map();
    let orderInvoiceOverrides = new Map();
    let transferFullInventoryRows = [];
    let transferLowStockRows = [];
    let transferFullInventoryFileName = '';
    let transferLowStockFileName = '';
    let transferRows = [];
    let transferQtyOverrides = new Map();
    let warehouseFullInventoryRows = [];
    let warehouseLowStockRows = [];
    let warehouseRows = [];
    let warehouseQtyOverrides = new Map();
    let warehouseTotalQtyOverrides = new Map();
    let warehouseSelectedStores = new Set();
    let warehouseFullInventoryFileName = '';
    let warehouseLowStockFileName = '';
    let activeWarehouseProgressId = '';
    let activeOrderProgressId = '';
    
    let currentMode = 'negative';
    let selectedCategory = '__all__';
    let searchTerm = '';
    let discordWebhooks = loadDiscordWebhooks();
    applyTheme(loadTheme());
    hydrateOrderVendorDropdown();

    function updateHeader(storeName, fileName, itemCount, totalRows, mode) {
        const cleanStore = (storeName || '').trim();
        const activeMode = mode || currentMode;
        const now = new Date();
        const dateStr = now.toLocaleString(); // full timestamp
        const printDateStr = now.toLocaleDateString();

        mainTitle.textContent = getReportLabel(activeMode);
        reportContext.hidden = !cleanStore && !fileName;
        reportStore.hidden = !cleanStore;
        reportStore.textContent = cleanStore;
        reportMeta.hidden = !fileName;
        reportMeta.textContent = fileName || '';

        generatedDate.textContent = `Generated: ${dateStr}`;
        generatedDate.hidden = (!totalRows);
        printReportTitle.textContent = getPrintReportTitle(activeMode);
        printStoreName.textContent = cleanStore || '';
        printGeneratedDate.textContent = printDateStr;

        if (totalRows === null) {
            summary.textContent = 'Drop a CSV file to build the report.';
            summary.className = 'summary-banner';
        } else if (activeMode === 'orderHelper') {
            summary.textContent = itemCount
                ? `Showing ${itemCount} order helper row(s) out of ${totalRows} product(s).`
                : `No order helper rows are visible out of ${totalRows} product(s).`;
            summary.className = 'summary-banner';
        } else if (activeMode === 'transferHelper') {
            summary.textContent = itemCount
                ? `Showing ${itemCount} transfer item(s) out of ${totalRows} product(s).`
                : `No transfer items are selected out of ${totalRows} product(s).`;
            summary.className = 'summary-banner';
        } else if (activeMode === 'warehouseOrder') {
            summary.textContent = itemCount
                ? `Showing ${itemCount} warehouse order item(s) out of ${totalRows} product(s).`
                : `No warehouse order items are selected out of ${totalRows} product(s).`;
            summary.className = 'summary-banner';
        } else if (activeMode === 'allByCategory') {
            const filterText = selectedCategory === '__all__' ? '' : ` in ${selectedCategory}`;
            const searchText = searchTerm ? ` matching "${searchTerm}"` : '';
            summary.textContent = `Showing ${itemCount} item(s)${filterText}${searchText} out of ${totalRows} data row(s).`;
            summary.className = 'summary-banner';
        } else {
            const searchText = searchTerm ? ` matching "${searchTerm}"` : '';
            if (lastReport && lastReport.mode === 'negative' && lastReport.surplusEnabled) {
                summary.textContent = `Found ${lastReport.negativeRowCount} negative row(s) and ${lastReport.surplusRowCount} surplus row(s) at ${formatOrderQty(lastReport.surplusThreshold)}+ qty${searchText} out of ${totalRows} data row(s).`;
            } else {
                summary.textContent = `Found ${itemCount} negative row(s)${searchText} out of ${totalRows} data row(s).`;
            }
            summary.className = itemCount ? 'summary-banner has-results' : 'summary-banner all-clear';
        }
    }

    function getReportLabel(mode) {
        if (mode === 'orderHelper') {
            return 'Order Helper';
        }
        if (mode === 'transferHelper') {
            return 'Store Transfers';
        }
        if (mode === 'warehouseOrder') {
            return 'Warehouse Ordering';
        }
        {}
        return mode === 'allByCategory' ? 'Full Inventory Reporting' : 'Negative Inventory Reporting';
    }

    function getPrintReportTitle(mode) {
        if (mode === 'orderHelper') {
            return 'Order Helper';
        }
        if (mode === 'transferHelper') {
            return 'Transfer Helper';
        }
        if (mode === 'warehouseOrder') {
            return 'Warehouse Order';
        }
        {}
        return mode === 'allByCategory' ? 'Full Inventory Report' : 'Negative Report';
    }

    function getCsvToolKey(mode = currentMode) {
        if (mode === 'orderHelper') {
            return 'orderHelper';
        }
        if (mode === 'negative' || mode === 'allByCategory') {
            return 'inventory';
        }
        return '';
    }

    function getUploaderPrompt(mode = currentMode) {
        if (mode === 'orderHelper') {
            return 'Choose a sales and stock CSV';
        }
        if (mode === 'transferHelper') {
            return 'Use the two Transfer Helper upload boxes below';
        }
        if (mode === 'warehouseOrder') {
            return 'Use the two Warehouse Ordering upload boxes below';
        }
        {}
        return 'Choose an inventory CSV';
    }

    function syncCurrentFileForMode(mode = currentMode) {
        const key = getCsvToolKey(mode);
        currentFile = key ? csvFilesByTool[key] : null;
        fileInput.value = '';
        uploaderText.textContent = currentFile ? `Loaded: ${currentFile.name}` : getUploaderPrompt(mode);
    }

    function showNotice(message) {
        copyNotice.textContent = message;
        setTimeout(() => {
            if (copyNotice.textContent === message) {
                copyNotice.textContent = '';
            }
        }, 2500);
    }

    function showConfirmDialog(message, title = 'Attention!') {
        return new Promise(resolve => {
            let resolved = false;
            const closeDialog = (result) => {
                if (resolved) {
                    return;
                }
                resolved = true;
                confirmDialog.hidden = true;
                confirmDialogOk.removeEventListener('click', handleOk);
                confirmDialogCancel.removeEventListener('click', handleCancel);
                confirmDialog.removeEventListener('click', handleOverlayClick);
                document.removeEventListener('keydown', handleKeydown);
                resolve(result);
            };
            const handleOk = () => closeDialog(true);
            const handleCancel = () => closeDialog(false);
            const handleOverlayClick = (event) => {
                if (event.target === confirmDialog) {
                    closeDialog(false);
                }
            };
            const handleKeydown = (event) => {
                if (event.key === 'Escape') {
                    closeDialog(false);
                }
            };

            confirmDialogTitle.textContent = title;
            confirmDialogMessage.textContent = message;
            confirmDialog.hidden = false;
            confirmDialogOk.addEventListener('click', handleOk);
            confirmDialogCancel.addEventListener('click', handleCancel);
            confirmDialog.addEventListener('click', handleOverlayClick);
            document.addEventListener('keydown', handleKeydown);
            confirmDialogOk.focus();
        });
    }

    function setOrderGuideOpen(isOpen) {
        orderGuideTooltip.hidden = !isOpen;
        orderGuideToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function setNegativeGuideOpen(isOpen) {
        negativeGuideTooltip.hidden = !isOpen;
        negativeGuideToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function getSurplusThreshold() {
        const parsed = Number(surplusThreshold.value);
        return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 50;
    }

    function syncSurplusControls() {
        surplusThreshold.disabled = !surplusToggle.checked;
    }

    function syncWarehouseInvoiceField() {
        const transferOnly = warehouseTransferOnly.checked;
        warehouseInvoiceInput.disabled = transferOnly;
        warehouseInvoiceInput.closest('.field')?.classList.toggle('is-muted', transferOnly);
        if (warehouseInvoiceNote) {
            warehouseInvoiceNote.textContent = transferOnly
                ? 'Transfer Only is on. Warehouse invoice is not used.'
                : 'Used only for warehouse purchase orders.';
        }
    }

    function formatSavedOrderTime(value) {
        if (!value) {
            return '';
        }

        const date = new Date(value);
        if (Number.isNaN(date.getTime())) {
            return '';
        }

        return date.toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        });
    }

    function mapToEntries(map) {
        return Array.from(map.entries());
    }

    function entriesToMap(entries) {
        return new Map(Array.isArray(entries) ? entries : []);
    }

    function createOrderProgressId(label) {
        const cleaned = String(label || 'order').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'order';
        return `${cleaned}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    }

    function openOrderProgressDb() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(orderProgressDbName, 1);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(orderProgressDbStore)) {
                    db.createObjectStore(orderProgressDbStore, { keyPath: 'id' });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function saveOrderSnapshotToDb(snapshot) {
        const db = await openOrderProgressDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(orderProgressDbStore, 'readwrite');
            tx.objectStore(orderProgressDbStore).put(snapshot);
            tx.oncomplete = () => {
                db.close();
                resolve();
            };
            tx.onerror = () => {
                db.close();
                reject(tx.error);
            };
        });
    }

    async function getOrderSnapshotFromDb(id) {
        if (!id) {
            return null;
        }

        const db = await openOrderProgressDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(orderProgressDbStore, 'readonly');
            const request = tx.objectStore(orderProgressDbStore).get(id);
            request.onsuccess = () => resolve(request.result || null);
            tx.oncomplete = () => db.close();
            tx.onerror = () => {
                db.close();
                reject(tx.error);
            };
        });
    }

    async function deleteOrderSnapshotFromDb(id) {
        if (!id) {
            return;
        }

        const db = await openOrderProgressDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(orderProgressDbStore, 'readwrite');
            tx.objectStore(orderProgressDbStore).delete(id);
            tx.oncomplete = () => {
                db.close();
                resolve();
            };
            tx.onerror = () => {
                db.close();
                reject(tx.error);
            };
        });
    }

    function getOrderSaveMeta(order) {
        return {
            version: 2,
            id: order.id,
            label: order.label || '',
            savedAt: order.savedAt || '',
            fileName: order.fileName || '',
            storeName: order.storeName || ''
        };
    }

    function getDefaultOrderSaveLabel() {
        const selectedStore = getSelectedStoreName();
        if (selectedStore) {
            return selectedStore;
        }

        if (storeInput.value.trim()) {
            return storeInput.value.trim();
        }

        if (currentFile && currentFile.name) {
            return currentFile.name.replace(/\.csv$/i, '').replace(/\s+/g, ' ').trim();
        }

        return 'Order Helper';
    }

    function normalizeOrderSaveLabel(value) {
        return String(value || '').replace(/\s+/g, ' ').trim() || getDefaultOrderSaveLabel();
    }

    function getDefaultWarehouseSaveLabel() {
        if (warehouseVendorInput.value.trim()) {
            return warehouseVendorInput.value.trim();
        }
        if (warehouseInvoiceInput.value.trim()) {
            return warehouseInvoiceInput.value.trim();
        }
        if (warehouseLowStockFileName) {
            return warehouseLowStockFileName.replace(/\.csv$/i, '').replace(/\s+/g, ' ').trim();
        }
        return 'Warehouse Order';
    }

    function normalizeWarehouseSaveLabel(value) {
        return String(value || '').replace(/\s+/g, ' ').trim() || getDefaultWarehouseSaveLabel();
    }

    function readSavedOrderListRaw() {
        try {
            const raw = localStorage.getItem(orderProgressListStorageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && Array.isArray(parsed.orders)) {
                return parsed;
            }
        } catch (err) {
            console.error(err);
        }

        return { version: 2, activeId: '', orders: [] };
    }

    function migrateLegacySavedOrder(list) {
        if (list.orders.length) {
            return list;
        }

        try {
            const rawLegacy = localStorage.getItem(orderProgressStorageKey);
            const legacy = rawLegacy ? JSON.parse(rawLegacy) : null;
            if (!legacy || (!Array.isArray(legacy.orderRawRows) && !Array.isArray(legacy.customOrderRows))) {
                return list;
            }

            const label = normalizeOrderSaveLabel(legacy.storeName || legacy.fileName || 'Saved Order');
            const migrated = {
                ...legacy,
                id: createOrderProgressId(label),
                label,
                savedAt: legacy.savedAt || new Date().toISOString()
            };

            list.orders = [migrated];
            list.activeId = migrated.id;
            localStorage.setItem(orderProgressListStorageKey, JSON.stringify(list));
            localStorage.removeItem(orderProgressStorageKey);
        } catch (err) {
            console.error(err);
        }

        return list;
    }

    function getSavedOrderList() {
        const list = migrateLegacySavedOrder(readSavedOrderListRaw());
        return {
            version: 2,
            activeId: list.activeId || '',
            orders: Array.isArray(list.orders)
                ? list.orders.filter(order => order && order.id).sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base' }))
                : []
        };
    }

    function writeSavedOrderList(list) {
        const orders = trimSavedOrderList(Array.isArray(list.orders) ? list.orders : [], list.activeId || '')
            .map(getOrderSaveMeta);
        const normalized = {
            version: 2,
            activeId: list.activeId || '',
            orders
        };
        localStorage.setItem(orderProgressListStorageKey, JSON.stringify(normalized));
        localStorage.removeItem(orderProgressStorageKey);
    }

    function getSelectedSavedOrder(list = getSavedOrderList()) {
        const selectedId = savedOrderSelect.value || activeOrderProgressId || list.activeId || '';
        return list.orders.find(order => order.id === selectedId) || null;
    }

    function trimSavedOrderList(orders, activeId = '') {
        if (!Array.isArray(orders) || orders.length <= maxSavedOrderHelpers) {
            return Array.isArray(orders) ? orders : [];
        }

        const sorted = orders.slice().sort((a, b) => {
            if (a && a.id === activeId) return -1;
            if (b && b.id === activeId) return 1;
            return new Date(b && b.savedAt || 0).getTime() - new Date(a && a.savedAt || 0).getTime();
        });

        return sorted.slice(0, maxSavedOrderHelpers);
    }

    function populateSavedOrderSelect(list = getSavedOrderList()) {
        const selectedId = savedOrderSelect.value || activeOrderProgressId || list.activeId || '';
        const selectedExists = list.orders.some(order => order.id === selectedId);

        savedOrderSelect.innerHTML = '';
        if (!list.orders.length) {
            const option = document.createElement('option');
            option.value = '';
            option.textContent = 'No saved orders';
            savedOrderSelect.appendChild(option);
            savedOrderSelect.value = '';
            return null;
        }

        list.orders.forEach(order => {
            const option = document.createElement('option');
            option.value = order.id;
            const savedTime = formatSavedOrderTime(order.savedAt);
            option.textContent = `${order.label || order.fileName || 'Saved Order'}${savedTime ? ` - ${savedTime}` : ''}`;
            savedOrderSelect.appendChild(option);
        });

        savedOrderSelect.value = selectedExists ? selectedId : list.orders[0].id;
        return getSelectedSavedOrder(list);
    }

    function updateOrderProgressControls() {
        const hasOrderWork = orderRawRows.length > 0 || customOrderRows.length > 0;
        const list = getSavedOrderList();
        const selected = populateSavedOrderSelect(list);

        if (hasOrderWork && !orderSaveLabelInput.value.trim()) {
            orderSaveLabelInput.value = getDefaultOrderSaveLabel();
        }

        saveOrderProgressBtn.disabled = !hasOrderWork;
        restoreOrderProgressBtn.disabled = !selected;
        clearOrderProgressBtn.disabled = !selected;

        if (selected) {
            const savedTime = formatSavedOrderTime(selected.savedAt);
            orderSaveStatus.textContent = `${list.orders.length} saved order(s). Selected: ${selected.label || selected.fileName || 'Saved Order'}${savedTime ? ` at ${savedTime}` : ''}.`;
        } else if (hasOrderWork) {
            orderSaveStatus.textContent = 'Order progress will autosave under the label above.';
        } else {
            orderSaveStatus.textContent = 'No saved order yet.';
        }
    }

    async function saveOrderProgress({ showMessage = false } = {}) {
        if (!orderRawRows.length && !customOrderRows.length) {
            updateOrderProgressControls();
            return false;
        }

        const list = getSavedOrderList();
        const label = normalizeOrderSaveLabel(orderSaveLabelInput.value);
        let saveId = activeOrderProgressId;
        const selectedId = savedOrderSelect.value;
        const existingById = list.orders.find(order => order.id === saveId);
        const existingByLabel = list.orders.find(order => String(order.label || '').toLowerCase() === label.toLowerCase());

        if (!existingById && existingByLabel) {
            saveId = existingByLabel.id;
        } else if (!existingById && selectedId) {
            const selected = list.orders.find(order => order.id === selectedId);
            if (selected && String(selected.label || '').toLowerCase() === label.toLowerCase()) {
                saveId = selectedId;
            }
        }

        if (!saveId || !list.orders.some(order => order.id === saveId)) {
            saveId = createOrderProgressId(label);
        }

        const snapshot = {
            version: 2,
            id: saveId,
            label,
            savedAt: new Date().toISOString(),
            fileName: currentFile ? currentFile.name : 'Saved order progress',
            storeName: storeInput.value,
            orderRawRows,
            customOrderRows,
            orderQtyOverrides: mapToEntries(orderQtyOverrides),
            orderVendorOverrides: mapToEntries(orderVendorOverrides),
            orderInvoiceOverrides: mapToEntries(orderInvoiceOverrides),
            controls: {
                salesMultiplier: orderSalesMultiplier.value,
                safetyStock: orderSafetyStock.value,
                casePack: orderCasePack.value,
                showSales60: orderShowSales60.checked,
                showSales90: orderShowSales90.checked,
                onlySold30: orderOnlySold30.checked,
                source: orderSourceInput.value,
                invoice: orderInvoiceInput.value,
                showMode: orderShowMode.value,
                vendorFilter: orderVendorFilter.value,
                search: orderSearchInput.value,
                sort: orderProductSort.value
            }
        };

        try {
            const nextOrders = list.orders.filter(order => order.id !== saveId);
            nextOrders.push(snapshot);
            const trimmedOrders = trimSavedOrderList(nextOrders, saveId);
            await saveOrderSnapshotToDb(snapshot);
            writeSavedOrderList({ version: 2, activeId: saveId, orders: trimmedOrders });
            activeOrderProgressId = saveId;
            savedOrderSelect.value = saveId;
            orderSaveLabelInput.value = label;
            if (showMessage) {
                showNotice(`Order progress saved as ${label}.`);
            }
            updateOrderProgressControls();
            return true;
        } catch (err) {
            console.error(err);
            orderSaveStatus.textContent = 'Could not save order progress. Restart Syncventory and try again.';
            if (showMessage) {
                showNotice('Could not save order progress.');
            }
            return false;
        }
    }

    async function clearSavedOrderProgress(showMessage = true) {
        const list = getSavedOrderList();
        const selected = getSelectedSavedOrder(list);
        if (!selected) {
            updateOrderProgressControls();
            return;
        }

        const nextOrders = list.orders.filter(order => order.id !== selected.id);
        const nextActiveId = (activeOrderProgressId === selected.id || list.activeId === selected.id)
            ? ''
            : activeOrderProgressId || list.activeId;
        writeSavedOrderList({ version: 2, activeId: nextActiveId, orders: nextOrders });
        if (activeOrderProgressId === selected.id) {
            activeOrderProgressId = '';
        }
        try {
            await deleteOrderSnapshotFromDb(selected.id);
        } catch (err) {
            console.error(err);
        }
        updateOrderProgressControls();
        if (showMessage) {
            showNotice(`Cleared saved order ${selected.label || selected.fileName || ''}.`);
        }
    }

    function applySavedOrderControls(controls = {}) {
        orderSalesMultiplier.value = controls.salesMultiplier ?? orderSalesMultiplier.value;
        orderSafetyStock.value = controls.safetyStock ?? orderSafetyStock.value;
        orderCasePack.value = controls.casePack ?? orderCasePack.value;
        orderShowSales60.checked = Boolean(controls.showSales60);
        orderShowSales90.checked = Boolean(controls.showSales90);
        orderOnlySold30.checked = Boolean(controls.onlySold30);
        const savedVendor = String(controls.source ?? '').replace(/\s+/g, ' ').trim();
        if (savedVendor && !getAllOrderVendorNames().some(vendor => vendor.toLowerCase() === savedVendor.toLowerCase())) {
            customOrderVendors = uniqueVendorNames([...customOrderVendors, savedVendor]);
            saveCustomOrderVendors();
        }
        hydrateOrderVendorDropdown(savedVendor);
        orderInvoiceInput.value = controls.invoice ?? '';
        orderShowMode.value = controls.showMode || 'orders';
        orderSearchInput.value = controls.search ?? '';
        orderProductSort.value = controls.sort || 'productAsc';
    }

    async function restoreOrderProgress() {
        const list = getSavedOrderList();
        const selected = getSelectedSavedOrder(list);
        if (!selected) {
            showNotice('No saved order found.');
            updateOrderProgressControls();
            return;
        }

        let saved = selected;
        try {
            saved = await getOrderSnapshotFromDb(selected.id) || selected;
        } catch (err) {
            console.error(err);
        }

        if (!Array.isArray(saved.orderRawRows) && !Array.isArray(saved.customOrderRows)) {
            showNotice('Saved order data was not found. Save this order again to rebuild it.');
            updateOrderProgressControls();
            return;
        }

        lastReport = null;
        currentFile = {
            name: saved.fileName || 'Saved order progress',
            restoredOrderProgress: true
        };
        csvFilesByTool.orderHelper = currentFile;
        orderRawRows = Array.isArray(saved.orderRawRows) ? saved.orderRawRows : [];
        customOrderRows = Array.isArray(saved.customOrderRows) ? saved.customOrderRows : [];
        orderQtyOverrides = entriesToMap(saved.orderQtyOverrides);
        orderVendorOverrides = entriesToMap(saved.orderVendorOverrides);
        orderInvoiceOverrides = entriesToMap(saved.orderInvoiceOverrides);
        activeOrderProgressId = saved.id || '';
        savedOrderSelect.value = activeOrderProgressId;
        orderSaveLabelInput.value = saved.label || saved.storeName || saved.fileName || '';
        applySavedOrderControls(saved.controls || {});
        populateOrderVendorFilter();
        if (saved.controls && saved.controls.vendorFilter) {
            orderVendorFilter.value = saved.controls.vendorFilter;
        }
        if (saved.storeName) {
            setStoreName(saved.storeName);
        }
        uploaderText.textContent = `Restored: ${currentFile.name}`;
        fileInput.value = '';
        clearBtn.disabled = false;
        setMode('orderHelper');
        renderOrderHelper();
        updateOrderProgressControls();
        showNotice(`Restored ${saved.label || saved.fileName || 'saved order'}.`);
    }

    function getSavedWarehouseList() {
        const saved = readStoredJson(warehouseProgressListStorageKey, { version: 1, activeId: '', orders: [] });
        return {
            version: 1,
            activeId: saved.activeId || '',
            orders: Array.isArray(saved.orders)
                ? saved.orders.filter(order => order && order.id).sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base' }))
                : []
        };
    }

    function writeSavedWarehouseList(list) {
        localStorage.setItem(warehouseProgressListStorageKey, JSON.stringify({
            version: 1,
            activeId: list.activeId || '',
            orders: Array.isArray(list.orders) ? list.orders : []
        }));
    }

    function getSelectedSavedWarehouse(list = getSavedWarehouseList()) {
        const selectedId = savedWarehouseSelect.value || activeWarehouseProgressId || list.activeId || '';
        return list.orders.find(order => order.id === selectedId) || null;
    }

    function populateSavedWarehouseSelect(list = getSavedWarehouseList()) {
        const selectedId = savedWarehouseSelect.value || activeWarehouseProgressId || list.activeId || '';
        const selectedExists = list.orders.some(order => order.id === selectedId);

        savedWarehouseSelect.innerHTML = '';
        if (!list.orders.length) {
            const option = document.createElement('option');
            option.value = '';
            option.textContent = 'No saved warehouse orders';
            savedWarehouseSelect.appendChild(option);
            savedWarehouseSelect.value = '';
            return null;
        }

        list.orders.forEach(order => {
            const option = document.createElement('option');
            option.value = order.id;
            const savedTime = formatSavedOrderTime(order.savedAt);
            option.textContent = `${order.label || 'Warehouse Order'}${savedTime ? ` - ${savedTime}` : ''}`;
            savedWarehouseSelect.appendChild(option);
        });

        savedWarehouseSelect.value = selectedExists ? selectedId : list.orders[0].id;
        return getSelectedSavedWarehouse(list);
    }

    function updateWarehouseProgressControls() {
        const hasWarehouseWork = warehouseFullInventoryRows.length > 0 || warehouseLowStockRows.length > 0 || warehouseQtyOverrides.size > 0 || warehouseTotalQtyOverrides.size > 0;
        const list = getSavedWarehouseList();
        const selected = populateSavedWarehouseSelect(list);

        if (hasWarehouseWork && !warehouseSaveLabelInput.value.trim()) {
            warehouseSaveLabelInput.value = getDefaultWarehouseSaveLabel();
        }

        saveWarehouseProgressBtn.disabled = !hasWarehouseWork;
        restoreWarehouseProgressBtn.disabled = !selected;
        clearWarehouseProgressBtn.disabled = !selected;

        if (selected) {
            const savedTime = formatSavedOrderTime(selected.savedAt);
            warehouseSaveStatus.textContent = `${list.orders.length} saved warehouse order(s). Selected: ${selected.label || 'Warehouse Order'}${savedTime ? ` at ${savedTime}` : ''}.`;
        } else if (hasWarehouseWork) {
            warehouseSaveStatus.textContent = 'Warehouse progress will autosave under the label above.';
        } else {
            warehouseSaveStatus.textContent = 'No saved warehouse order yet.';
        }
    }

    function saveWarehouseProgress({ showMessage = false } = {}) {
        if (!warehouseFullInventoryRows.length && !warehouseLowStockRows.length) {
            updateWarehouseProgressControls();
            return false;
        }

        const list = getSavedWarehouseList();
        const label = normalizeWarehouseSaveLabel(warehouseSaveLabelInput.value);
        let saveId = activeWarehouseProgressId;
        const selectedId = savedWarehouseSelect.value;
        const existingById = list.orders.find(order => order.id === saveId);
        const existingByLabel = list.orders.find(order => String(order.label || '').toLowerCase() === label.toLowerCase());

        if (!existingById && existingByLabel) {
            saveId = existingByLabel.id;
        } else if (!existingById && selectedId) {
            const selected = list.orders.find(order => order.id === selectedId);
            if (selected && String(selected.label || '').toLowerCase() === label.toLowerCase()) {
                saveId = selectedId;
            }
        }

        if (!saveId || !list.orders.some(order => order.id === saveId)) {
            saveId = createOrderProgressId(label);
        }

        const snapshot = {
            version: 1,
            id: saveId,
            label,
            savedAt: new Date().toISOString(),
            fullInventoryFileName: warehouseFullInventoryFileName,
            lowStockFileName: warehouseLowStockFileName,
            warehouseFullInventoryRows,
            warehouseLowStockRows,
            warehouseQtyOverrides: mapToEntries(warehouseQtyOverrides),
            warehouseTotalQtyOverrides: mapToEntries(warehouseTotalQtyOverrides),
            warehouseSelectedStores: Array.from(warehouseSelectedStores),
            controls: {
                search: warehouseSearchInput.value,
                category: warehouseCategoryFilter.value,
                vendor: warehouseVendorInput.value,
                invoice: warehouseInvoiceInput.value,
                showSales7: warehouseShowSales7.checked,
                showSales30: warehouseShowSales30.checked,
                transferOnly: warehouseTransferOnly.checked
            }
        };

        try {
            const nextOrders = list.orders.filter(order => order.id !== saveId);
            nextOrders.push(snapshot);
            writeSavedWarehouseList({ version: 1, activeId: saveId, orders: nextOrders });
            activeWarehouseProgressId = saveId;
            savedWarehouseSelect.value = saveId;
            warehouseSaveLabelInput.value = label;
            updateWarehouseProgressControls();
            if (showMessage) {
                showNotice(`Warehouse order saved as ${label}.`);
            }
            return true;
        } catch (err) {
            console.error(err);
            warehouseSaveStatus.textContent = 'Could not save warehouse progress. The CSV may be too large for this browser.';
            if (showMessage) {
                showNotice('Could not save warehouse progress.');
            }
            return false;
        }
    }

    function restoreWarehouseProgress() {
        const list = getSavedWarehouseList();
        const saved = getSelectedSavedWarehouse(list);
        if (!saved) {
            showNotice('No saved warehouse order found.');
            updateWarehouseProgressControls();
            return;
        }

        warehouseFullInventoryRows = Array.isArray(saved.warehouseFullInventoryRows) ? saved.warehouseFullInventoryRows : [];
        warehouseLowStockRows = Array.isArray(saved.warehouseLowStockRows) ? saved.warehouseLowStockRows : [];
        warehouseFullInventoryFileName = saved.fullInventoryFileName || '';
        warehouseLowStockFileName = saved.lowStockFileName || '';
        warehouseQtyOverrides = entriesToMap(saved.warehouseQtyOverrides);
        warehouseTotalQtyOverrides = entriesToMap(saved.warehouseTotalQtyOverrides);
        warehouseSelectedStores = new Set(Array.isArray(saved.warehouseSelectedStores) ? saved.warehouseSelectedStores : []);
        activeWarehouseProgressId = saved.id || '';
        savedWarehouseSelect.value = activeWarehouseProgressId;
        warehouseSaveLabelInput.value = saved.label || '';

        const controls = saved.controls || {};
        warehouseSearchInput.value = controls.search || '';
        warehouseVendorInput.value = controls.vendor || '';
        warehouseInvoiceInput.value = controls.invoice || '';
        warehouseShowSales7.checked = controls.showSales7 !== false;
        warehouseShowSales30.checked = controls.showSales30 !== false;
        warehouseTransferOnly.checked = Boolean(controls.transferOnly);
        warehouseFullInvStatus.textContent = warehouseFullInventoryFileName ? `Restored full inventory: ${warehouseFullInventoryFileName}` : 'Choose the full inventory report with all store quantities.';
        warehouseLowStockStatus.textContent = warehouseLowStockFileName ? `Restored low stock: ${warehouseLowStockFileName}` : 'Choose the low stock report with 7 / 30 day sales for all stores.';
        setMode('warehouseOrder');
        renderWarehouseOrder();
        if (controls.category) {
            warehouseCategoryFilter.value = controls.category;
            renderWarehouseOrder();
        }
        updateWarehouseProgressControls();
        showNotice(`Restored ${saved.label || 'warehouse order'}.`);
    }

    function clearSavedWarehouseProgress(showMessage = true) {
        const list = getSavedWarehouseList();
        const selected = getSelectedSavedWarehouse(list);
        if (!selected) {
            updateWarehouseProgressControls();
            return;
        }

        const nextOrders = list.orders.filter(order => order.id !== selected.id);
        const nextActiveId = (activeWarehouseProgressId === selected.id || list.activeId === selected.id)
            ? ''
            : activeWarehouseProgressId || list.activeId;
        writeSavedWarehouseList({ version: 1, activeId: nextActiveId, orders: nextOrders });
        if (activeWarehouseProgressId === selected.id) {
            activeWarehouseProgressId = '';
        }
        updateWarehouseProgressControls();
        if (showMessage) {
            showNotice(`Cleared saved warehouse order ${selected.label || ''}.`);
        }
    }

    function normalizeOrderHeader(value) {
        return String(value || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function getOrderField(row, names) {
        for (const name of names) {
            const key = Object.keys(row).find(header => normalizeOrderHeader(header) === normalizeOrderHeader(name));
            if (key) {
                return row[key];
            }
        }

        return '';
    }

    function orderNumber(value) {
        const cleaned = String(value ?? '').replace(/[$,%]/g, '').replace(/,/g, '').trim();
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function roundUpToPack(qty, pack) {
        const cleanPack = Math.max(1, Math.floor(orderNumber(pack)));
        return Math.ceil(qty / cleanPack) * cleanPack;
    }

    function formatOrderQty(value) {
        const number = Number(value);
        return number % 1 === 0 ? number.toFixed(0) : number.toFixed(2);
    }

    function normalizeOrderMoney(value) {
        const cleaned = String(value ?? '').replace(/[$,]/g, '').trim();
        return cleaned;
    }

    function parseOrderRows(text) {
        const rows = parseCSV(text);
        if (rows.length < 2) {
            return [];
        }

        const headers = rows[0].map(header => String(header || '').replace(/^\uFEFF/, '').trim());
        return rows.slice(1)
            .filter(row => row.some(value => String(value || '').trim()))
            .map(row => Object.fromEntries(headers.map((header, index) => [header, String(row[index] || '').trim()])))
            .filter(row => getOrderField(row, ['Product name', 'Product Name', 'Product', 'Item Name', 'Name']));
    }

    function isLowStockOrderRow(row) {
        return getOrderField(row, ['Low stock qty', 'Low Stock Qty', 'Low Stock Quantity', 'Low Stock']) !== ''
            || getOrderField(row, ['Last Sales/7 Days', 'Last Sales 7 Days', '7 Day Sales']) !== ''
            || getOrderField(row, ['Last Sales/30 Days', 'Last Sales 30 Days', '30 Day Sales']) !== '';
    }

    function getOrderGroupName(row) {
        return getOrderField(row, ['Vendor', 'Vendor Name'])
            || getOrderField(row, ['Category', 'Department'])
            || 'No Category';
    }

    function getOrderCategoryName(row) {
        return getOrderField(row, ['Category', 'Categories', 'Department', 'Dept'])
            || getOrderGroupName(row)
            || 'New Product';
    }

    function getOrderCategoryOptions() {
        return Array.from(new Set(orderRawRows.map(getOrderGroupName).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    function getNewProductCategoryOptions() {
        return Array.from(new Set([
            ...orderRawRows.map(getOrderCategoryName),
            ...customOrderRows.map(row => row.vendor)
        ].map(category => String(category || '').replace(/\s+/g, ' ').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    function generateNewProductSku() {
        const existingSkus = new Set(customOrderRows.map(row => row.sku).filter(Boolean));
        let sku = '';

        do {
            sku = `9${Math.floor(Math.random() * 100000000000).toString().padStart(11, '0')}`;
        } while (existingSkus.has(sku));

        return sku;
    }

    function getVisibleOrderSalesColumns() {
        const columns = [
            { key: 'sales7', label: '7 Day', shortLabel: '7D', csvHeader: 'Last Sales/7 Days' },
            { key: 'sales30', label: '30 Day', shortLabel: '30D', csvHeader: 'Last Sales/30 Days' }
        ];

        if (orderShowSales60.checked) {
            columns.push({ key: 'sales60', label: '60 Day', shortLabel: '60D', csvHeader: 'Last Sales/60 Days' });
        }

        if (orderShowSales90.checked) {
            columns.push({ key: 'sales90', label: '90 Day', shortLabel: '90D', csvHeader: 'Last Sales/90 Days' });
        }

        return columns;
    }

    function getOrderRowKey(row, index) {
        const id = getOrderField(row, ['ID', 'Id', 'Product ID', 'SKU', 'Sku', 'Barcode', 'UPC']);
        const product = getOrderField(row, ['Product name', 'Product Name', 'Product', 'Item Name', 'Name']);
        const group = getOrderGroupName(row);
        return [id || index, product, group].join('::');
    }

    function getDefaultInvoiceForVendor(vendor) {
        return vendor && vendor === orderSourceInput.value.trim()
            ? orderInvoiceInput.value.trim()
            : '';
    }

    function getInvoiceForOrderVendor(vendor, excludeOrderKey = '') {
        const cleanVendor = vendor.replace(/\s+/g, ' ').trim();
        if (!cleanVendor) {
            return '';
        }

        const defaultInvoice = getDefaultInvoiceForVendor(cleanVendor);
        if (defaultInvoice) {
            return defaultInvoice;
        }

        const matchingRow = orderCalculatedRows.find(row => {
            return row.orderKey !== excludeOrderKey
                && row.orderVendor === cleanVendor
                && row.orderInvoice;
        });

        return matchingRow ? matchingRow.orderInvoice : '';
    }

    function getCustomOrderRows() {
        return customOrderRows.map(row => ({
            ...row,
            orderVendor: orderVendorOverrides.has(row.orderKey) ? orderVendorOverrides.get(row.orderKey) : row.orderVendor,
            orderInvoice: orderInvoiceOverrides.has(row.orderKey) ? orderInvoiceOverrides.get(row.orderKey) : row.orderInvoice,
            suggested: orderQtyOverrides.has(row.orderKey) ? orderQtyOverrides.get(row.orderKey) : row.suggested
        }));
    }

    function calculateOrderRows() {
        const multiplier = Math.max(0, orderNumber(orderSalesMultiplier.value));
        const safety = Math.max(0, orderNumber(orderSafetyStock.value));
        const pack = Math.max(1, orderNumber(orderCasePack.value));
        const defaultOrderVendor = orderSourceInput.value.trim();

        const calculatedRows = orderRawRows.map((row, rowIndex) => {
            const isLowStock = isLowStockOrderRow(row);
            const orderKey = getOrderRowKey(row, rowIndex);
            const sales7 = isLowStock ? orderNumber(getOrderField(row, ['Last Sales/7 Days', 'Last Sales 7 Days', '7 Day Sales'])) : 0;
            const sales30 = isLowStock ? orderNumber(getOrderField(row, ['Last Sales/30 Days', 'Last Sales 30 Days', '30 Day Sales'])) : 0;
            const sales60 = isLowStock ? orderNumber(getOrderField(row, ['Last Sales/60 Days', 'Last Sales 60 Days', '60 Day Sales'])) : 0;
            const sales90 = isLowStock ? orderNumber(getOrderField(row, ['Last Sales/90 Days', 'Last Sales 90 Days', '90 Day Sales'])) : 0;
            const sold = isLowStock
                ? sales7
                : orderNumber(getOrderField(row, ['Qty Sold', 'Sold', 'Quantity Sold', 'Last Sales/30 Days', 'Last Sales 30 Days']));
            const onHand = orderNumber(getOrderField(row, ['Qty On Hand', 'On Hand', 'Quantity On Hand', 'QOH', 'Qty', 'Quantity']));
            const purchased = isLowStock ? orderNumber(getOrderField(row, ['Purchased Qty', 'Purchased Quantity', 'On Order', 'Incoming Qty'])) : 0;
            const targetRaw = Math.max(sold * multiplier, safety);
            const target = Math.ceil(targetRaw);
            const available = onHand;
            const needed = Math.max(0, targetRaw - available);
            const calculatedSuggested = needed > 0 ? roundUpToPack(needed, pack) : 0;
            const suggested = orderQtyOverrides.has(orderKey) ? orderQtyOverrides.get(orderKey) : calculatedSuggested;
            const sourceGroup = getOrderGroupName(row);
            const orderVendor = orderVendorOverrides.has(orderKey)
                ? orderVendorOverrides.get(orderKey)
                : defaultOrderVendor;
            const orderInvoice = orderInvoiceOverrides.has(orderKey)
                ? orderInvoiceOverrides.get(orderKey)
                : getDefaultInvoiceForVendor(orderVendor);

            return {
                orderKey,
                sourceType: isLowStock ? 'lowStock' : 'standard',
                vendor: sourceGroup,
                orderVendor,
                orderInvoice,
                product: getOrderField(row, ['Product name', 'Product Name', 'Product', 'Item Name', 'Name']),
                price: normalizeOrderMoney(getOrderField(row, ['Price', 'Retail Price', 'Unit Price'])),
                cost: normalizeOrderMoney(getOrderField(row, ['Cost', 'Unit Cost', 'Average Cost'])),
                sold,
                sales7,
                sales30,
                sales60,
                sales90,
                onHand,
                purchased,
                target,
                suggested
            };
        }).filter(row => row.product);

        orderCalculatedRows = [...calculatedRows, ...getCustomOrderRows()].filter(row => row.product);
    }

    function getVisibleOrderRows() {
        const vendor = orderVendorFilter.value;
        const search = orderSearchInput.value.toLowerCase().trim();
        const showMode = orderShowMode.value;
        const onlySold30 = orderOnlySold30.checked;

        const rows = orderCalculatedRows.filter(row => {
            const modeMatches = showMode === 'all'
                || (showMode === 'orders' && row.suggested > 0)
                || (showMode === 'sold' && row.sold > 0)
                || (showMode === 'out' && row.onHand <= 0);
            const vendorMatches = !vendor || row.vendor === vendor;
            const searchMatches = !search || row.product.toLowerCase().includes(search);
            const sold30Matches = !onlySold30 || row.sales30 > 0 || row.suggested > 0 || row.sourceType === 'custom';

            return modeMatches && vendorMatches && searchMatches && sold30Matches;
        });

        return sortOrderRows(rows);
    }

    function sortOrderRows(rows) {
        const sortMode = orderProductSort.value;
        const sortedRows = [...rows];

        if (sortMode === 'csv') {
            return sortedRows;
        }

        sortedRows.sort((a, b) => {
            const productCompare = a.product.localeCompare(b.product, undefined, {
                numeric: true,
                sensitivity: 'base'
            });

            return sortMode === 'productDesc' ? -productCompare : productCompare;
        });

        return sortedRows;
    }

    function normalizeStoreKey(value) {
        return normalizeOrderHeader(value);
    }

    function matchKnownStoreName(value) {
        const normalizedValue = normalizeStoreKey(value);
        if (!normalizedValue) {
            return '';
        }
        const aliases = {
            dville: ['diberville', 'diberville'],
            tillmans: ['rangeline', 'tillmans'],
            hillcrest: ['hillcrest'],
            airport: ['airport'],
            semmes: ['semmes'],
            daphne: ['daphne'],
            saraland: ['saraland'],
            warehouse: ['warehouse']
        };
        const aliasMatch = storeNames.find(store => {
            const normalizedStore = normalizeStoreKey(store);
            return (aliases[normalizedStore] || []).some(alias => normalizedValue.includes(alias));
        });
        if (aliasMatch) {
            return aliasMatch;
        }
        return storeNames.find(store => {
            const normalizedStore = normalizeStoreKey(store);
            return normalizedStore && (normalizedValue.includes(normalizedStore) || normalizedStore.includes(normalizedValue));
        }) || String(value || '').replace(/\s+/g, ' ').trim();
    }

    function findStoreForHeader(header) {
        const normalizedHeader = normalizeStoreKey(header);
        return storeNames.find(store => {
            const normalizedStore = normalizeStoreKey(store);
            return normalizedStore && normalizedHeader.includes(normalizedStore);
        }) || '';
    }

    function getTransferProductName(row) {
        return getOrderField(row, ['Product name', 'Product Name', 'Product', 'Item Name', 'Item', 'Name']);
    }

    function getTransferSku(row) {
        return getOrderField(row, ['SKU', 'Sku', 'Barcode', 'UPC', 'ID', 'Id', 'Product ID']);
    }

    function getTransferCategory(row) {
        return getOrderField(row, ['Category', 'Categories', 'Department', 'Dept', 'Group']) || 'Uncategorized';
    }

    function getTransferQtyField(row) {
        return getOrderField(row, ['Qty', 'Quantity', 'On Hand', 'OnHand', 'QOH', 'Stock', 'Qty On Hand', 'Quantity On Hand']);
    }

    function parseStoreMetricMap(value) {
        const text = String(value || '').replace(/\u00a0/g, ' ').trim();
        const metrics = {};

        if (!text) {
            return metrics;
        }

        const storeValuePattern = /([^:]+):\s*(-?\d+(?:\.\d+)?)/g;
        let match;
        while ((match = storeValuePattern.exec(text)) !== null) {
            const store = matchKnownStoreName(match[1]);
            if (store) {
                metrics[store] = orderNumber(match[2]);
            }
        }

        if (!Object.keys(metrics).length) {
            const plainNumber = orderNumber(text);
            if (Number.isFinite(plainNumber)) {
                metrics.__single = plainNumber;
            }
        }

        return metrics;
    }

    function getStoreMetric(metrics, store) {
        if (!metrics || typeof metrics !== 'object') {
            return 0;
        }
        if (Object.prototype.hasOwnProperty.call(metrics, store)) {
            return orderNumber(metrics[store]);
        }
        if (Object.prototype.hasOwnProperty.call(metrics, '__single')) {
            return orderNumber(metrics.__single);
        }
        return 0;
    }

    function getTransferSales7(row) {
        return orderNumber(getOrderField(row, ['Last Sales/7 Days', 'Last Sales 7 Days', '7 Day Sales', 'Sales 7 Days', '7 Day']));
    }

    function getTransferSales30(row) {
        return orderNumber(getOrderField(row, ['Last Sales/30 Days', 'Last Sales 30 Days', '30 Day Sales', 'Sales 30 Days', '30 Day']));
    }

    function normalizeTransferMatch(value) {
        return normalizeOrderHeader(value);
    }

    function getTransferMatchKey(product, sku) {
        const cleanSku = normalizeTransferMatch(sku);
        if (cleanSku) {
            return `sku:${cleanSku}`;
        }

        return `name:${normalizeTransferMatch(product)}`;
    }

    function csvRowsToObjects(text) {
        const rows = parseCSV(text);
        if (rows.length < 2) {
            return [];
        }

        const headers = rows[0].map(header => String(header || '').replace(/^\uFEFF/, '').trim());
        return rows.slice(1)
            .filter(row => row.some(value => String(value || '').trim()))
            .map(row => Object.fromEntries(headers.map((header, index) => [header, String(row[index] || '').trim()])));
    }

    function parseTransferFullInventoryRows(text) {
        return csvRowsToObjects(text)
            .map((row, index) => {
                const product = getTransferProductName(row);
                const sku = getTransferSku(row);
                const qty = orderNumber(getTransferQtyField(row));
                return {
                    key: getTransferMatchKey(product, sku) || `source:${index}`,
                    nameKey: normalizeTransferMatch(product),
                    skuKey: normalizeTransferMatch(sku),
                    product,
                    sku,
                    category: getTransferCategory(row),
                    qtyByStore: parseStoreMetricMap(getTransferQtyField(row)),
                    sourceQty: qty
                };
            })
            .filter(row => row.product);
    }

    function parseTransferLowStockRows(text) {
        return csvRowsToObjects(text)
            .map((row, index) => {
                const product = getTransferProductName(row);
                const sku = getTransferSku(row);
                const destinationQty = orderNumber(getTransferQtyField(row));
                return {
                    key: getTransferMatchKey(product, sku) || `low:${index}`,
                    nameKey: normalizeTransferMatch(product),
                    skuKey: normalizeTransferMatch(sku),
                    product,
                    sku,
                    category: getTransferCategory(row),
                    qtyByStore: parseStoreMetricMap(getTransferQtyField(row)),
                    sales7ByStore: parseStoreMetricMap(getOrderField(row, ['Last Sales/7 Days', 'Last Sales 7 Days', '7 Day Sales', 'Sales 7 Days', '7 Day'])),
                    sales30ByStore: parseStoreMetricMap(getOrderField(row, ['Last Sales/30 Days', 'Last Sales 30 Days', '30 Day Sales', 'Sales 30 Days', '30 Day'])),
                    destinationQty,
                    sales7: getTransferSales7(row),
                    sales30: getTransferSales30(row)
                };
            })
            .filter(row => row.product);
    }

    function buildTransferMatchedRows() {
        const sourceBySku = new Map();
        const sourceByName = new Map();

        transferFullInventoryRows.forEach(row => {
            if (row.skuKey && !sourceBySku.has(row.skuKey)) {
                sourceBySku.set(row.skuKey, row);
            }
            if (row.nameKey && !sourceByName.has(row.nameKey)) {
                sourceByName.set(row.nameKey, row);
            }
        });

        transferRows = transferLowStockRows.map((lowRow, index) => {
            const sourceRow = (lowRow.skuKey && sourceBySku.get(lowRow.skuKey))
                || (lowRow.nameKey && sourceByName.get(lowRow.nameKey))
                || null;
            const sourceQty = sourceRow ? getStoreMetric(sourceRow.qtyByStore, transferFromStore.value) : 0;
            const sku = lowRow.sku || (sourceRow ? sourceRow.sku : '');

            return {
                key: lowRow.key || `transfer:${index}`,
                product: lowRow.product,
                category: lowRow.category || (sourceRow ? sourceRow.category : '') || 'Uncategorized',
                sku,
                sourceQty,
                destinationQty: getStoreMetric(lowRow.qtyByStore, transferToStore.value),
                sales7: getStoreMetric(lowRow.sales7ByStore, transferToStore.value),
                sales30: getStoreMetric(lowRow.sales30ByStore, transferToStore.value),
                matched: Boolean(sourceRow)
            };
        }).sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }));
    }

    function addTransferStock(productMap, product, sku, store, qty) {
        const cleanProduct = String(product || '').replace(/\s+/g, ' ').trim();
        const cleanStore = matchKnownStoreName(store);
        const cleanQty = Number(qty);

        if (!cleanProduct || !cleanStore || !Number.isFinite(cleanQty)) {
            return;
        }

        const key = `${cleanProduct.toLowerCase()}::${String(sku || '').trim().toLowerCase()}`;
        if (!productMap.has(key)) {
            productMap.set(key, {
                key,
                product: cleanProduct,
                sku: String(sku || '').trim(),
                stocks: {}
            });
        }

        const item = productMap.get(key);
        item.stocks[cleanStore] = (item.stocks[cleanStore] || 0) + cleanQty;
    }

    function parseTransferRows(text) {
        const rows = parseCSV(text);
        if (rows.length < 2) {
            return [];
        }

        const headers = rows[0].map(header => String(header || '').replace(/^\uFEFF/, '').trim());
        const objects = rows.slice(1)
            .filter(row => row.some(value => String(value || '').trim()))
            .map(row => Object.fromEntries(headers.map((header, index) => [header, String(row[index] || '').trim()])));
        const productMap = new Map();
        const storeFieldNames = ['Store', 'Store Name', 'Location', 'Location Name', 'Outlet'];
        const qtyFieldNames = ['Qty', 'Quantity', 'On Hand', 'OnHand', 'QOH', 'Stock'];
        const hasLongStoreColumn = objects.some(row => getOrderField(row, storeFieldNames));
        const hasLongQtyColumn = objects.some(row => getOrderField(row, qtyFieldNames) !== '');

        if (hasLongStoreColumn && hasLongQtyColumn) {
            objects.forEach(row => {
                const product = getTransferProductName(row);
                const sku = getTransferSku(row);
                const store = getOrderField(row, storeFieldNames);
                const qty = orderNumber(getOrderField(row, qtyFieldNames));
                addTransferStock(productMap, product, sku, store, qty);
            });
        } else {
            const storeColumns = headers
                .map((header, index) => ({ header, index, store: findStoreForHeader(header) }))
                .filter(column => column.store);

            objects.forEach(row => {
                const product = getTransferProductName(row);
                const sku = getTransferSku(row);
                storeColumns.forEach(column => {
                    const qty = orderNumber(row[column.header]);
                    addTransferStock(productMap, product, sku, column.store, qty);
                });
            });
        }

        return Array.from(productMap.values())
            .filter(row => row.product && Object.keys(row.stocks).length)
            .sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }));
    }

    function populateTransferStoreSelects() {
        const currentFrom = transferFromStore.value;
        const currentTo = transferToStore.value;

        [transferFromStore, transferToStore].forEach(select => {
            select.innerHTML = '';
            storeNames.forEach(store => {
                const option = document.createElement('option');
                option.value = store;
                option.textContent = store;
                select.appendChild(option);
            });
        });

        transferFromStore.value = storeNames.includes(currentFrom) ? currentFrom : (storeNames[0] || '');
        const fallbackTo = storeNames.find(store => store !== transferFromStore.value) || storeNames[0] || '';
        transferToStore.value = storeNames.includes(currentTo) && currentTo !== transferFromStore.value ? currentTo : fallbackTo;
    }

    function getTransferQty(row) {
        return transferQtyOverrides.get(row.key) || 0;
    }

    function getTransferSourceQty(row) {
        return orderNumber(row.sourceQty);
    }

    function getSelectedTransferRows() {
        return transferRows
            .map(row => ({ ...row, transferQty: getTransferQty(row), sourceQty: getTransferSourceQty(row) }))
            .filter(row => row.transferQty > 0);
    }

    function getVisibleTransferRows() {
        const search = transferSearchInput.value.toLowerCase().trim();
        const category = transferCategoryFilter.value;
        return transferRows
            .map(row => ({ ...row, transferQty: getTransferQty(row), sourceQty: getTransferSourceQty(row) }))
            .filter(row => {
                if (row.transferQty > 0) {
                    return true;
                }

                const categoryMatches = !category || row.category === category;
                const searchMatches = !search
                    || row.product.toLowerCase().includes(search)
                    || row.sku.toLowerCase().includes(search)
                    || row.category.toLowerCase().includes(search);

                return categoryMatches && searchMatches;
            });
    }

    function populateTransferCategoryFilter() {
        const currentCategory = transferCategoryFilter.value;
        const categories = Array.from(new Set(transferRows.map(row => row.category || 'Uncategorized')))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

        transferCategoryFilter.innerHTML = '<option value="">All categories</option>';
        categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            transferCategoryFilter.appendChild(option);
        });

        transferCategoryFilter.value = categories.includes(currentCategory) ? currentCategory : '';
        transferCategoryFilter.disabled = categories.length === 0;
    }

    function updateTransferSummary(visibleRows) {
        const selectedRows = getSelectedTransferRows();
        const availableRows = transferRows.filter(row => row.matched && getTransferSourceQty(row) > 0);
        const totalUnits = selectedRows.reduce((sum, row) => sum + row.transferQty, 0);
        const fromStore = transferFromStore.value || 'source store';
        const toStore = transferToStore.value || 'destination store';
        const hasBothFiles = transferFullInventoryRows.length && transferLowStockRows.length;

        transferTotalProducts.textContent = transferRows.length;
        transferAvailableProducts.textContent = availableRows.length;
        transferSelectedItems.textContent = selectedRows.length;
        transferTotalUnits.textContent = formatOrderQty(totalUnits);
        exportTransferCsvBtn.disabled = selectedRows.length === 0 || !hasBothFiles || !fromStore || !toStore || fromStore === toStore;
        transferPrintBtn.disabled = !hasBothFiles || transferRows.length === 0;
        transferSendBtn.disabled = selectedRows.length === 0 || !hasBothFiles || !fromStore || !toStore || fromStore === toStore;
        printBtn.disabled = transferPrintBtn.disabled;
        sendDiscordBtn.disabled = transferSendBtn.disabled;

        if (!transferFullInventoryRows.length && !transferLowStockRows.length) {
            transferStatusText.textContent = 'Upload a full inventory CSV and a low stock CSV to build a transfer.';
        } else if (!transferFullInventoryRows.length) {
            transferStatusText.textContent = 'Full Inventory CSV is still needed for the store you are pulling from.';
        } else if (!transferLowStockRows.length) {
            transferStatusText.textContent = 'Low Stock CSV is still needed for the store you are sending to.';
        } else if (!transferRows.length) {
            transferStatusText.textContent = 'No matching low stock products were found.';
        } else if (fromStore === toStore) {
            transferStatusText.textContent = 'Choose two different stores for the transfer.';
        } else {
            transferStatusText.textContent = `Matched ${availableRows.length} item(s) with stock from ${fromStore}. Low stock sales are for ${toStore}.`;
        }

        const transferFileLabel = [transferFullInventoryFileName, transferLowStockFileName].filter(Boolean).join(' + ');
        updateHeader(storeInput.value, transferFileLabel || null, selectedRows.length, transferRows.length, 'transferHelper');
    }

    function buildTransferTable(rows) {
        const table = document.createElement('table');
        table.className = 'transfer-table';

        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        ['Product name', 'Category', 'SKU', `${transferFromStore.value} qty`, `${transferToStore.value} qty`, '7 day sales', '30 day sales', 'Transfer qty'].forEach(label => {
            const th = document.createElement('th');
            th.textContent = label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        rows.forEach(row => {
            const tr = document.createElement('tr');
            tr.classList.toggle('needs-order', row.transferQty > 0);

            const nameTd = document.createElement('td');
            nameTd.textContent = row.product;
            tr.appendChild(nameTd);

            const categoryTd = document.createElement('td');
            categoryTd.textContent = row.category || '';
            tr.appendChild(categoryTd);

            const skuTd = document.createElement('td');
            skuTd.textContent = row.sku || '';
            tr.appendChild(skuTd);

            const stockTd = document.createElement('td');
            stockTd.textContent = formatOrderQty(row.sourceQty);
            if (!row.matched) {
                stockTd.classList.add('muted-cell');
                stockTd.textContent = 'No match';
            }
            tr.appendChild(stockTd);

            const destinationTd = document.createElement('td');
            destinationTd.textContent = formatOrderQty(row.destinationQty);
            tr.appendChild(destinationTd);

            const sales7Td = document.createElement('td');
            sales7Td.textContent = formatOrderQty(row.sales7);
            tr.appendChild(sales7Td);

            const sales30Td = document.createElement('td');
            sales30Td.textContent = formatOrderQty(row.sales30);
            tr.appendChild(sales30Td);

            const qtyTd = document.createElement('td');
            const input = document.createElement('input');
            input.className = 'transfer-qty-input';
            input.type = 'number';
            input.min = '0';
            input.step = '1';
            input.value = row.transferQty ? formatOrderQty(row.transferQty) : '';
            input.placeholder = '0';
            input.addEventListener('input', () => {
                const qty = Math.max(0, orderNumber(input.value));
                if (qty > 0) {
                    transferQtyOverrides.set(row.key, qty);
                } else {
                    transferQtyOverrides.delete(row.key);
                }
                tr.classList.toggle('needs-order', qty > 0);
                updateTransferSummary(getVisibleTransferRows());
            });
            input.addEventListener('change', () => {
                const qty = Math.max(0, orderNumber(input.value));
                input.value = qty ? formatOrderQty(qty) : '';
            });
            qtyTd.appendChild(input);
            tr.appendChild(qtyTd);

            tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        return table;
    }

    function renderTransferHelper() {
        populateTransferStoreSelects();
        buildTransferMatchedRows();
        populateTransferCategoryFilter();
        const visibleRows = getVisibleTransferRows();
        lastReport = { mode: 'transferHelper', totalRows: transferRows.length };
        updateTransferSummary(visibleRows);

        tableContainer.innerHTML = '';
        if (!transferFullInventoryRows.length || !transferLowStockRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">Upload both CSV files above to match transfer items side by side.</p>';
        } else if (!transferRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">No low stock products were found to match.</p>';
        } else if (!visibleRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">No transfer items match the current store/search.</p>';
        } else {
            tableContainer.appendChild(buildTransferTable(visibleRows));
        }
    }

    function exportTransferRows() {
        const rows = getSelectedTransferRows();
        if (!rows.length) {
            showNotice('Add a transfer qty first.');
            return;
        }

        const csv = buildTransferCsv(rows);
        const fromStore = sanitizeFilePart(transferFromStore.value, 'From');
        const toStore = sanitizeFilePart(transferToStore.value, 'To');
        const datePart = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');

        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `Transfer ${fromStore} to ${toStore} ${datePart}.csv`);
        showNotice(`Transfer CSV exported with ${rows.length} item(s).`);
    }

    function buildTransferCsv(rows) {
        const csv = ['NAME,QTY', ...rows.map(row => {
            const name = String(row.product).replace(/"/g, '""');
            const escapedName = /[",\r\n]/.test(name) ? `"${name}"` : name;
            return `${escapedName},${row.transferQty}`;
        })].join('\r\n');
        return csv;
    }

    function buildTransferDiscordAttachment(rows) {
        const fromStore = sanitizeFilePart(transferFromStore.value, 'From');
        const toStore = sanitizeFilePart(transferToStore.value, 'To');
        const datePart = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        return {
            blob: new Blob([buildTransferCsv(rows)], { type: 'text/csv;charset=utf-8;' }),
            name: `Transfer ${fromStore} to ${toStore} ${datePart}.csv`
        };
    }

    function parseWarehouseFullInventoryRows(text) {
        return parseTransferFullInventoryRows(text).map(row => ({
            ...row,
            warehouseQty: getStoreMetric(row.qtyByStore, 'Warehouse')
        }));
    }

    function parseWarehouseLowStockRows(text) {
        return parseTransferLowStockRows(text);
    }

    function getWarehouseStoreList() {
        return storeNames.filter(store => normalizeOrderHeader(store) !== 'warehouse');
    }

    function ensureWarehouseSelectedStores() {
        if (!warehouseSelectedStores.size) {
            getWarehouseStoreList().forEach(store => warehouseSelectedStores.add(store));
        }
    }

    function renderWarehouseStoreToggles() {
        ensureWarehouseSelectedStores();
        warehouseStoreToggles.innerHTML = '';
        getWarehouseStoreList().forEach(store => {
            const label = document.createElement('label');
            label.className = 'sales-toggle warehouse-store-toggle';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = warehouseSelectedStores.has(store);
            input.addEventListener('change', () => {
                if (input.checked) {
                    warehouseSelectedStores.add(store);
                } else {
                    warehouseSelectedStores.delete(store);
                }
                renderWarehouseOrder();
                saveWarehouseProgress();
            });
            const span = document.createElement('span');
            span.textContent = store;
            label.appendChild(input);
            label.appendChild(span);
            warehouseStoreToggles.appendChild(label);
        });
    }

    function buildWarehouseRows() {
        const sourceBySku = new Map();
        const sourceByName = new Map();
        warehouseFullInventoryRows.forEach(row => {
            if (row.skuKey && !sourceBySku.has(row.skuKey)) {
                sourceBySku.set(row.skuKey, row);
            }
            if (row.nameKey && !sourceByName.has(row.nameKey)) {
                sourceByName.set(row.nameKey, row);
            }
        });

        warehouseRows = warehouseLowStockRows.map((lowRow, index) => {
            const sourceRow = (lowRow.skuKey && sourceBySku.get(lowRow.skuKey))
                || (lowRow.nameKey && sourceByName.get(lowRow.nameKey))
                || null;
            const selectedStores = Array.from(warehouseSelectedStores);
            const storeMetrics = {};
            let totalSales7 = 0;
            let totalSales30 = 0;

            selectedStores.forEach(store => {
                const sales7 = getStoreMetric(lowRow.sales7ByStore, store);
                const sales30 = getStoreMetric(lowRow.sales30ByStore, store);
                const onHand = getStoreMetric(lowRow.qtyByStore, store);
                storeMetrics[store] = { onHand, sales7, sales30 };
                totalSales7 += sales7;
                totalSales30 += sales30;
            });

            return {
                key: lowRow.key || `warehouse:${index}`,
                product: lowRow.product,
                category: lowRow.category || 'Uncategorized',
                sku: lowRow.sku || (sourceRow ? sourceRow.sku : ''),
                warehouseQty: sourceRow ? getStoreMetric(sourceRow.qtyByStore, 'Warehouse') : 0,
                matched: Boolean(sourceRow),
                storeMetrics,
                totalSales7,
                totalSales30
            };
        }).sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }));
    }

    function getWarehouseOrderKey(row, store) {
        return `${row.key}::${normalizeOrderHeader(store)}`;
    }

    function getWarehouseStoreOrderQty(row, store) {
        return warehouseQtyOverrides.get(getWarehouseOrderKey(row, store)) || 0;
    }

    function getWarehouseOrderByStore(row, stores = getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store))) {
        return Object.fromEntries(stores.map(store => [store, getWarehouseStoreOrderQty(row, store)]));
    }

    function getWarehouseOrderQty(row, stores) {
        return Object.values(getWarehouseOrderByStore(row, stores)).reduce((sum, qty) => sum + orderNumber(qty), 0);
    }

    function getWarehouseTotalOrderQty(row, stores) {
        if (warehouseTotalQtyOverrides.has(row.key)) {
            return warehouseTotalQtyOverrides.get(row.key);
        }

        return getWarehouseOrderQty(row, stores);
    }

    function getSelectedWarehouseRows() {
        const selectedStores = getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store));
        return warehouseRows
            .map(row => {
                const orderByStore = getWarehouseOrderByStore(row, selectedStores);
                const orderQty = Object.values(orderByStore).reduce((sum, qty) => sum + orderNumber(qty), 0);
                return { ...row, orderByStore, orderQty, totalOrderQty: getWarehouseTotalOrderQty(row, selectedStores) };
            })
            .filter(row => row.orderQty > 0);
    }

    function getSelectedWarehouseTotalRows() {
        const selectedStores = getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store));
        return warehouseRows
            .map(row => {
                const orderByStore = getWarehouseOrderByStore(row, selectedStores);
                const orderQty = Object.values(orderByStore).reduce((sum, qty) => sum + orderNumber(qty), 0);
                const totalOrderQty = getWarehouseTotalOrderQty(row, selectedStores);
                return { ...row, orderByStore, orderQty, totalOrderQty };
            })
            .filter(row => row.totalOrderQty > 0)
            .map(row => ({ ...row, orderQty: row.totalOrderQty }));
    }

    function getVisibleWarehouseRows() {
        const search = warehouseSearchInput.value.toLowerCase().trim();
        const category = warehouseCategoryFilter.value;
        const selectedStores = getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store));
        return warehouseRows
            .map(row => {
                const orderByStore = getWarehouseOrderByStore(row, selectedStores);
                const orderQty = Object.values(orderByStore).reduce((sum, qty) => sum + orderNumber(qty), 0);
                return { ...row, orderByStore, orderQty, totalOrderQty: getWarehouseTotalOrderQty(row, selectedStores) };
            })
            .filter(row => {
                if (row.orderQty > 0) {
                    return true;
                }
                const categoryMatches = !category || row.category === category;
                const searchMatches = !search
                    || row.product.toLowerCase().includes(search)
                    || row.sku.toLowerCase().includes(search)
                    || row.category.toLowerCase().includes(search);
                return categoryMatches && searchMatches;
            });
    }

    function populateWarehouseCategoryFilter() {
        const currentCategory = warehouseCategoryFilter.value;
        const categories = Array.from(new Set(warehouseRows.map(row => row.category || 'Uncategorized')))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        warehouseCategoryFilter.innerHTML = '<option value="">All categories</option>';
        categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            warehouseCategoryFilter.appendChild(option);
        });
        warehouseCategoryFilter.value = categories.includes(currentCategory) ? currentCategory : '';
        warehouseCategoryFilter.disabled = categories.length === 0;
    }

    function updateWarehouseSummary() {
        const selectedRows = getSelectedWarehouseRows();
        const selectedTotalRows = getSelectedWarehouseTotalRows();
        const hasBothFiles = warehouseFullInventoryRows.length && warehouseLowStockRows.length;
        const matchedRows = warehouseRows.filter(row => row.matched);
        const totalUnits = selectedRows.reduce((sum, row) => sum + row.orderQty, 0);
        warehouseTotalProducts.textContent = warehouseRows.length;
        warehouseMatchedProducts.textContent = matchedRows.length;
        warehouseOrderedItems.textContent = selectedRows.length;
        warehouseTotalUnits.textContent = formatOrderQty(totalUnits);
        warehousePrintBtn.disabled = !hasBothFiles || warehouseRows.length === 0;
        warehouseDiscordBtn.disabled = !hasBothFiles || (warehouseTransferOnly.checked ? selectedRows.length === 0 : selectedTotalRows.length === 0);

        if (!warehouseFullInventoryRows.length && !warehouseLowStockRows.length) {
            warehouseStatusText.textContent = 'Upload a full inventory CSV and a low stock CSV to build a warehouse order.';
        } else if (!warehouseFullInventoryRows.length) {
            warehouseStatusText.textContent = 'Full Inventory CSV is still needed.';
        } else if (!warehouseLowStockRows.length) {
            warehouseStatusText.textContent = 'Low Stock CSV is still needed.';
        } else {
            warehouseStatusText.textContent = warehouseTransferOnly.checked
                ? 'Transfer Only is on. Discord will send selected store transfer CSVs to the warehouse channel.'
                : 'Discord will send the warehouse purchase-order CSV plus selected store transfer CSVs to the warehouse channel.';
        }

        const fileLabel = [warehouseFullInventoryFileName, warehouseLowStockFileName].filter(Boolean).join(' + ');
        updateHeader(storeInput.value, fileLabel || null, selectedRows.length, warehouseRows.length, 'warehouseOrder');
        updateWarehouseProgressControls();
    }

    function buildWarehouseTable(rows) {
        const selectedStores = getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store));
        const table = document.createElement('table');
        table.className = 'warehouse-order-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        const headers = ['Product name', 'Category', 'WH Qty', 'Total order'];
        selectedStores.forEach(store => {
            headers.push(`${store} stock`);
            if (warehouseShowSales7.checked) {
                headers.push(`${store} 7D`);
            }
            if (warehouseShowSales30.checked) {
                headers.push(`${store} 30D`);
            }
            headers.push(`${store} order`);
        });
        if (warehouseShowSales7.checked) {
            headers.push('Total 7D');
        }
        if (warehouseShowSales30.checked) {
            headers.push('Total 30D');
        }
        headers.forEach(label => {
            const th = document.createElement('th');
            th.textContent = label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        rows.forEach(row => {
            const tr = document.createElement('tr');
            tr.classList.toggle('needs-order', row.orderQty > 0);
            [row.product, row.category || '', formatOrderQty(row.warehouseQty)].forEach((value, index) => {
                const td = document.createElement('td');
                td.textContent = value;
                if (index === 2 && !row.matched) {
                    td.textContent = 'No match';
                    td.classList.add('muted-cell');
                }
                tr.appendChild(td);
            });
            const totalOrderTd = document.createElement('td');
            const totalInput = document.createElement('input');
            totalInput.className = 'transfer-qty-input warehouse-total-order-input';
            totalInput.type = 'number';
            totalInput.min = '0';
            totalInput.step = '1';
            totalInput.value = row.totalOrderQty ? formatOrderQty(row.totalOrderQty) : '';
            totalInput.placeholder = '0';
            totalInput.setAttribute('aria-label', `Total order qty for ${row.product}`);
            totalInput.addEventListener('change', () => {
                const rawValue = totalInput.value.trim();
                if (rawValue === '') {
                    warehouseTotalQtyOverrides.delete(row.key);
                } else {
                    warehouseTotalQtyOverrides.set(row.key, Math.max(0, orderNumber(rawValue)));
                }
                saveWarehouseProgress();
                renderWarehouseOrder();
            });
            totalOrderTd.appendChild(totalInput);
            tr.appendChild(totalOrderTd);
            selectedStores.forEach(store => {
                const metrics = row.storeMetrics[store] || { sales7: 0, sales30: 0 };
                const stockTd = document.createElement('td');
                stockTd.textContent = formatOrderQty(metrics.onHand || 0);
                tr.appendChild(stockTd);
                if (warehouseShowSales7.checked) {
                    const td = document.createElement('td');
                    td.textContent = formatOrderQty(metrics.sales7);
                    tr.appendChild(td);
                }
                if (warehouseShowSales30.checked) {
                    const td = document.createElement('td');
                    td.textContent = formatOrderQty(metrics.sales30);
                    tr.appendChild(td);
                }
                const qtyTd = document.createElement('td');
                const input = document.createElement('input');
                input.className = 'transfer-qty-input';
                input.type = 'number';
                input.min = '0';
                input.step = '1';
                input.value = row.orderByStore && row.orderByStore[store] ? formatOrderQty(row.orderByStore[store]) : '';
                input.placeholder = '0';
                input.setAttribute('aria-label', `Order qty for ${row.product} at ${store}`);
                input.addEventListener('input', () => {
                    const rawValue = input.value.trim();
                    const qty = rawValue === '' ? 0 : Math.max(0, orderNumber(rawValue));
                    const key = getWarehouseOrderKey(row, store);
                    if (rawValue === '') {
                        warehouseQtyOverrides.delete(key);
                    } else {
                        warehouseQtyOverrides.set(key, qty);
                    }
                    tr.classList.toggle('needs-order', getWarehouseOrderQty(row, selectedStores) > 0);
                    updateWarehouseSummary();
                    saveWarehouseProgress();
                });
                input.addEventListener('change', () => {
                    const rawValue = input.value.trim();
                    const key = getWarehouseOrderKey(row, store);
                    if (rawValue === '') {
                        warehouseQtyOverrides.delete(key);
                        input.value = '';
                        renderWarehouseOrder();
                        return;
                    }
                    const qty = Math.max(0, orderNumber(rawValue));
                    warehouseQtyOverrides.set(key, qty);
                    input.value = qty ? formatOrderQty(qty) : '';
                    saveWarehouseProgress();
                    renderWarehouseOrder();
                });
                qtyTd.appendChild(input);
                tr.appendChild(qtyTd);
            });
            if (warehouseShowSales7.checked) {
                const td = document.createElement('td');
                td.textContent = formatOrderQty(row.totalSales7);
                tr.appendChild(td);
            }
            if (warehouseShowSales30.checked) {
                const td = document.createElement('td');
                td.textContent = formatOrderQty(row.totalSales30);
                tr.appendChild(td);
            }
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        return table;
    }

    function renderWarehouseOrder() {
        syncWarehouseInvoiceField();
        renderWarehouseStoreToggles();
        buildWarehouseRows();
        populateWarehouseCategoryFilter();
        const visibleRows = getVisibleWarehouseRows();
        lastReport = { mode: 'warehouseOrder', totalRows: warehouseRows.length };
        updateWarehouseSummary();
        tableContainer.innerHTML = '';
        if (!warehouseFullInventoryRows.length || !warehouseLowStockRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">Upload both CSV files above to build warehouse ordering.</p>';
        } else if (!visibleRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">No warehouse order items match the current filters.</p>';
        } else {
            tableContainer.appendChild(buildWarehouseTable(visibleRows));
        }
    }

    function buildWarehouseOrderCsv(rows) {
        return ['NAME,QTY', ...rows.map(row => {
            const name = String(row.product).replace(/"/g, '""');
            const escapedName = /[",\r\n]/.test(name) ? `"${name}"` : name;
            return `${escapedName},${row.orderQty}`;
        })].join('\r\n');
    }

    function getWarehouseStoreOrderRows(storeName, rows = getSelectedWarehouseRows()) {
        return rows
            .map(row => ({
                ...row,
                orderQty: orderNumber(row.orderByStore && row.orderByStore[storeName])
            }))
            .filter(row => row.orderQty > 0);
    }

    function getTransferStoreCode(storeName) {
        const normalized = normalizeOrderHeader(storeName);
        const specialCodes = {
            airport: 'A',
            daphne: 'D',
            dville: 'DV',
            hillcrest: 'H',
            saraland: 'SL',
            semmes: 'SM',
            tillmans: 'T',
            warehouse: 'W'
        };

        if (specialCodes[normalized]) {
            return specialCodes[normalized];
        }

        const cleanStore = String(storeName || '').replace(/[^a-z0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
        if (!cleanStore) {
            return 'X';
        }

        const words = cleanStore.split(' ').filter(Boolean);
        return words.length > 1
            ? words.map(word => word[0]).join('').toUpperCase()
            : cleanStore.slice(0, 1).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'X';
    }

    function buildWarehouseTransferNumber(storeName, date = new Date()) {
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `WH${month}${day}${getTransferStoreCode(storeName)}`;
    }

    function buildWarehouseDiscordAttachment(rows, storeName = 'Warehouse', fileType = 'transfer', transferNumber = '') {
        const datePart = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        const vendorPart = sanitizeFilePart(warehouseVendorInput.value, '');
        const invoicePart = fileType === 'transfer'
            ? sanitizeFilePart(transferNumber || buildWarehouseTransferNumber(storeName), '')
            : sanitizeFilePart(warehouseInvoiceInput.value, '');
        const fileLabel = fileType === 'purchaseOrder' ? 'Purchase Order' : 'Transfer';
        const labelParts = [fileLabel, vendorPart, invoicePart, sanitizeFilePart(storeName, 'Store'), datePart].filter(Boolean);
        return {
            blob: new Blob([buildWarehouseOrderCsv(rows)], { type: 'text/csv;charset=utf-8;' }),
            name: `${labelParts.join(' ')}.csv`
        };
    }

    

    

    

    

    

    

    

    

    

    function populateOrderVendorFilter() {
        const currentVendor = orderVendorFilter.value;
        const vendors = getOrderCategoryOptions();

        orderVendorFilter.innerHTML = '<option value="">All categories / vendors</option>';
        vendors.forEach(vendor => {
            const option = document.createElement('option');
            option.value = vendor;
            option.textContent = vendor;
            orderVendorFilter.appendChild(option);
        });

        if (vendors.includes(currentVendor)) {
            orderVendorFilter.value = currentVendor;
        }
    }

    function populateNewProductCategorySelect(preferredValue = '') {
        const currentValue = preferredValue || newProductCategorySelect.value || orderVendorFilter.value;
        const categories = getNewProductCategoryOptions();
        const fallbackCategory = 'New Product';
        const options = categories.length ? categories : [fallbackCategory];
        const selectedValue = options.includes(currentValue) ? currentValue : options[0];

        newProductCategorySelect.innerHTML = '';
        options.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            newProductCategorySelect.appendChild(option);
        });
        newProductCategorySelect.value = selectedValue;
    }

    function orderRowsUseLowStock(rows) {
        return rows.some(row => row.sourceType === 'lowStock');
    }

    function orderRowsIncludeCustom(rows) {
        return rows.some(row => row.sourceType === 'custom');
    }

    function buildOrderReport() {
        return {
            mode: 'orderHelper',
            orderRows: orderCalculatedRows,
            totalRows: orderCalculatedRows.length
        };
    }

    function appendVendorOptions(select, currentValue, blankText) {
        const selectedValue = String(currentValue || '');
        const vendorValues = getAllOrderVendorNames();

        select.innerHTML = '';
        const blankOption = document.createElement('option');
        blankOption.value = '';
        blankOption.textContent = blankText;
        select.appendChild(blankOption);

        vendorValues.forEach(vendor => {
            const option = document.createElement('option');
            option.value = vendor;
            option.textContent = vendor;
            select.appendChild(option);
        });

        if (selectedValue && !vendorValues.includes(selectedValue)) {
            const option = document.createElement('option');
            option.value = selectedValue;
            option.textContent = selectedValue;
            select.appendChild(option);
        }

        select.value = selectedValue;
    }

    function populateOrderVendorSuggestions(rows = orderCalculatedRows) {
        if (!orderVendorSuggestions) {
            return;
        }

        const vendorValues = Array.from(new Set([
            ...Array.from(orderSourceInput.options).map(option => option.value),
            ...rows.map(row => row.orderVendor)
        ].map(value => String(value || '').replace(/\s+/g, ' ').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

        orderVendorSuggestions.innerHTML = '';
        vendorValues.forEach(vendor => {
            const option = document.createElement('option');
            option.value = vendor;
            orderVendorSuggestions.appendChild(option);
        });
    }

    function buildOrderTable(rows) {
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const tbody = document.createElement('tbody');
        const headerRow = document.createElement('tr');
        const usesLowStock = orderRowsUseLowStock(rows);
        const includesCustomRows = orderRowsIncludeCustom(rows);
        const salesColumns = getVisibleOrderSalesColumns();
        const headers = usesLowStock
            ? ['Category', ...(includesCustomRows ? ['SKU'] : []), 'Product', ...(includesCustomRows ? ['Price', 'Cost'] : []), 'Order Vendor', 'Invoice #', 'Qty', ...salesColumns.map(column => column.label), 'Order Qty']
            : ['Group', ...(includesCustomRows ? ['SKU'] : []), 'Product', ...(includesCustomRows ? ['Price', 'Cost'] : []), 'Order Vendor', 'Invoice #', 'Qty Sold', 'Qty On Hand', 'Target Stock', 'Order Qty'];
        populateOrderVendorSuggestions(rows);

        headers.forEach(header => {
            const th = document.createElement('th');
            th.textContent = header;
            headerRow.appendChild(th);
        });
        thead.appendChild(headerRow);
        table.appendChild(thead);

        rows.forEach(row => {
            const tr = document.createElement('tr');
            if (row.suggested > 0) {
                tr.className = 'needs-order';
            }

            const cells = usesLowStock
                ? [
                    { text: row.vendor },
                    ...(includesCustomRows ? [
                        { text: row.sourceType === 'custom' ? row.sku || '' : '' }
                    ] : []),
                    { text: row.product },
                    ...(includesCustomRows ? [
                        { text: row.price || '', className: 'qty' },
                        { text: row.cost || '', className: 'qty' }
                    ] : []),
                    { vendorValue: row.orderVendor, className: 'order-vendor', row },
                    { invoiceValue: row.orderInvoice, className: 'order-invoice', row },
                    { text: formatOrderQty(row.onHand), className: 'qty' },
                    ...salesColumns.map(column => ({ text: formatOrderQty(row[column.key]), className: 'qty' })),
                    { inputValue: formatOrderQty(row.suggested), className: 'order-qty', row }
                ]
                : [
                    { text: row.vendor },
                    ...(includesCustomRows ? [
                        { text: row.sourceType === 'custom' ? row.sku || '' : '' }
                    ] : []),
                    { text: row.product },
                    ...(includesCustomRows ? [
                        { text: row.price || '', className: 'qty' },
                        { text: row.cost || '', className: 'qty' }
                    ] : []),
                    { vendorValue: row.orderVendor, className: 'order-vendor', row },
                    { invoiceValue: row.orderInvoice, className: 'order-invoice', row },
                    { text: formatOrderQty(row.sold), className: 'qty' },
                    { text: formatOrderQty(row.onHand), className: 'qty' },
                    { text: formatOrderQty(row.target), className: 'qty' },
                    { inputValue: formatOrderQty(row.suggested), className: 'order-qty', row }
                ];

            cells.forEach(cell => {
                const td = document.createElement('td');
                if (cell.className) {
                    td.className = cell.className;
                }
                if (cell.vendorValue !== undefined) {
                    const select = document.createElement('select');
                    select.className = 'order-vendor-input';
                    appendVendorOptions(select, cell.vendorValue, 'Use top vendor');
                    select.dataset.orderKey = cell.row.orderKey;
                    select.setAttribute('aria-label', `Order vendor for ${cell.row.product}`);
                    select.addEventListener('change', () => {
                        updateManualOrderVendor(cell.row.orderKey, select.value);
                    });
                    td.appendChild(select);
                } else if (cell.invoiceValue !== undefined) {
                    const input = document.createElement('input');
                    input.className = 'order-invoice-input';
                    input.type = 'text';
                    input.value = cell.invoiceValue;
                    input.placeholder = orderInvoiceInput.value.trim() || 'Invoice';
                    input.dataset.orderKey = cell.row.orderKey;
                    input.dataset.orderVendor = cell.row.orderVendor;
                    input.setAttribute('aria-label', `Invoice number for ${cell.row.product}`);
                    input.addEventListener('input', () => {
                        updateManualOrderInvoice(cell.row.orderKey, input.value, input);
                    });
                    td.appendChild(input);
                } else if (cell.inputValue !== undefined) {
                    const input = document.createElement('input');
                    input.className = 'order-qty-input';
                    input.type = 'number';
                    input.min = '0';
                    input.step = '1';
                    input.value = cell.inputValue;
                    input.dataset.orderKey = cell.row.orderKey;
                    input.setAttribute('aria-label', `Order qty for ${cell.row.product}`);
                    input.addEventListener('input', () => {
                        updateManualOrderQty(cell.row.orderKey, input.value, tr, input);
                    });
                    input.addEventListener('change', () => {
                        updateManualOrderQty(cell.row.orderKey, input.value, tr, input, true);
                        if (currentMode === 'orderHelper' && orderShowMode.value !== 'all') {
                            renderOrderHelper();
                        }
                    });
                    td.appendChild(input);
                } else {
                    td.textContent = cell.text;
                }
                tr.appendChild(td);
            });

            tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        return table;
    }

    function updateManualOrderVendor(orderKey, value) {
        const row = orderCalculatedRows.find(item => item.orderKey === orderKey);
        if (!row) {
            return;
        }

        const vendor = value.replace(/\s+/g, ' ').trim();
        if (vendor) {
            orderVendorOverrides.set(orderKey, vendor);
            row.orderVendor = vendor;
        } else {
            orderVendorOverrides.delete(orderKey);
            row.orderVendor = orderSourceInput.value.trim();
        }

        const matchingInvoice = getInvoiceForOrderVendor(row.orderVendor, orderKey);
        if (matchingInvoice) {
            orderInvoiceOverrides.set(orderKey, matchingInvoice);
            row.orderInvoice = matchingInvoice;
        } else {
            orderInvoiceOverrides.delete(orderKey);
            row.orderInvoice = getDefaultInvoiceForVendor(row.orderVendor);
        }

        document.querySelectorAll('.order-invoice-input').forEach(input => {
            if (input.dataset.orderKey === orderKey) {
                input.value = row.orderInvoice;
                input.dataset.orderVendor = row.orderVendor;
            }
        });
        saveOrderProgress();
    }

    function applyInvoiceToMatchingOrderVendor(vendor, invoice) {
        const cleanVendor = vendor.replace(/\s+/g, ' ').trim();
        const cleanInvoice = invoice.replace(/\s+/g, ' ').trim();
        if (!cleanVendor) {
            return;
        }

        orderCalculatedRows.forEach(row => {
            if (row.orderVendor !== cleanVendor) {
                return;
            }

            if (cleanInvoice) {
                orderInvoiceOverrides.set(row.orderKey, cleanInvoice);
                row.orderInvoice = cleanInvoice;
            } else {
                orderInvoiceOverrides.delete(row.orderKey);
                row.orderInvoice = getDefaultInvoiceForVendor(row.orderVendor);
            }
        });

        document.querySelectorAll('.order-invoice-input').forEach(input => {
            if (input.dataset.orderVendor === cleanVendor) {
                input.value = cleanInvoice || getDefaultInvoiceForVendor(cleanVendor);
            }
        });
    }

    function applyTopInvoiceToSelectedOrderVendor() {
        const vendor = orderSourceInput.value.trim();
        if (!vendor) {
            return;
        }

        applyInvoiceToMatchingOrderVendor(vendor, orderInvoiceInput.value);
    }

    function updateManualOrderInvoice(orderKey, value, activeInput = null) {
        const row = orderCalculatedRows.find(item => item.orderKey === orderKey);
        if (!row) {
            return;
        }

        const invoice = value.replace(/\s+/g, ' ').trim();
        applyInvoiceToMatchingOrderVendor(row.orderVendor, invoice);

        if (activeInput) {
            activeInput.value = invoice || getDefaultInvoiceForVendor(row.orderVendor);
        }
        saveOrderProgress();
    }

    function updateManualOrderQty(orderKey, value, rowElement, input, normalize = false) {
        const row = orderCalculatedRows.find(item => item.orderKey === orderKey);
        if (!row) {
            return;
        }

        const qty = Math.max(0, orderNumber(value));
        row.suggested = qty;
        orderQtyOverrides.set(orderKey, qty);
        rowElement.classList.toggle('needs-order', qty > 0);
        if (input && (normalize || input.value !== '') && input.value !== formatOrderQty(qty)) {
            input.value = formatOrderQty(qty);
        }
        updateOrderHelperSummary(getVisibleOrderRows());
        saveOrderProgress();
    }

    function updateOrderHelperSummary(visibleRows) {
        const rowsWithOrders = orderCalculatedRows.filter(row => row.suggested > 0);
        const groupCount = new Set(orderCalculatedRows.map(row => row.vendor).filter(Boolean)).size;

        orderTotalProducts.textContent = orderCalculatedRows.length;
        orderItemsCount.textContent = rowsWithOrders.length;
        orderTotalUnits.textContent = formatOrderQty(rowsWithOrders.reduce((sum, row) => sum + row.suggested, 0));
        orderVendorCount.textContent = groupCount;

        if (!orderRawRows.length && !customOrderRows.length) {
            orderStatusText.textContent = 'Drop a low stock CSV to build an order.';
        } else if (!rowsWithOrders.length) {
            const filterText = orderOnlySold30.checked ? ' Showing only products with 30 day sales.' : '';
            orderStatusText.textContent = `Loaded ${orderCalculatedRows.length} product(s). Order qty is based on 7 day sales.${filterText} No order qty is suggested yet.`;
        } else {
            const filterText = orderOnlySold30.checked ? ' 30 day sales filter is on, and ordered items stay visible.' : '';
            orderStatusText.textContent = `Showing ${visibleRows.length} product(s). Order qty is based on 7 day sales.${filterText} ${rowsWithOrders.length} item(s) have suggested order qty.`;
        }

        downloadOrderCsvBtn.disabled = rowsWithOrders.length === 0;
        downloadOrderReviewCsvBtn.disabled = orderCalculatedRows.length === 0;
        printBtn.disabled = orderCalculatedRows.length === 0;
        sendDiscordBtn.disabled = visibleRows.length === 0;
        updateHeader(storeInput.value, currentFile ? currentFile.name : null, visibleRows.length, orderCalculatedRows.length, 'orderHelper');
    }

    function renderOrderHelper() {
        populateNewProductCategorySelect();
        calculateOrderRows();
        const visibleRows = getVisibleOrderRows();

        updateOrderHelperSummary(visibleRows);

        tableContainer.innerHTML = '';
        if (!orderRawRows.length && !customOrderRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">Drop a vendor order CSV to build suggested order quantities.</p>';
        } else if (!visibleRows.length) {
            tableContainer.innerHTML = '<p class="empty-state">No products match the current order filters.</p>';
        } else {
            tableContainer.appendChild(buildOrderTable(visibleRows));
        }

        lastReport = buildOrderReport();
        saveOrderProgress();
        updateOrderProgressControls();
    }

    function setNewProductPanelOpen(isOpen) {
        newProductPanel.hidden = !isOpen;
        if (isOpen) {
            populateNewProductCategorySelect(orderVendorFilter.value);
            newProductNameInput.focus();
        }
    }

    function clearNewProductForm() {
        newProductNameInput.value = '';
        populateNewProductCategorySelect(orderVendorFilter.value);
        newProductPriceInput.value = '';
        newProductCostInput.value = '';
        newProductQtyInput.value = '';
    }

    function addNewProductToOrder() {
        const product = newProductNameInput.value.replace(/\s+/g, ' ').trim();
        const category = newProductCategorySelect.value.trim() || 'New Product';
        const price = normalizeOrderMoney(newProductPriceInput.value);
        const cost = normalizeOrderMoney(newProductCostInput.value);
        const qty = Math.max(0, orderNumber(newProductQtyInput.value));

        if (!product) {
            showNotice('Enter a product name first.');
            newProductNameInput.focus();
            return;
        }

        if (qty <= 0) {
            showNotice('Enter an order qty greater than 0.');
            newProductQtyInput.focus();
            return;
        }

        const orderKey = `custom::${Date.now()}::${customOrderRows.length}`;
        const sku = generateNewProductSku();
        const orderVendor = orderSourceInput.value.trim();
        const orderInvoice = getDefaultInvoiceForVendor(orderVendor) || orderInvoiceInput.value.trim();
        const suggested = Math.ceil(qty);

        customOrderRows.push({
            orderKey,
            sourceType: 'custom',
            vendor: category,
            orderVendor,
            orderInvoice,
            sku,
            product,
            price,
            cost,
            sold: 0,
            sales7: 0,
            sales30: 0,
            sales60: 0,
            sales90: 0,
            onHand: 0,
            purchased: 0,
            target: suggested,
            suggested
        });

        clearNewProductForm();
        setNewProductPanelOpen(false);
        renderOrderHelper();
        showNotice(`${product} added with SKU ${sku}.`);
    }

    function exportOrderRows(rows, filename) {
        const usesLowStock = orderRowsUseLowStock(rows);
        const includesCustomRows = orderRowsIncludeCustom(rows);
        const salesColumns = getVisibleOrderSalesColumns();
        const headers = usesLowStock
            ? ['Category', ...(includesCustomRows ? ['SKU'] : []), 'Product name', ...(includesCustomRows ? ['Price', 'Cost'] : []), 'Order Vendor', 'Invoice #', 'Qty', ...salesColumns.map(column => column.csvHeader), 'Order Qty']
            : ['Group', ...(includesCustomRows ? ['SKU'] : []), 'Product name', ...(includesCustomRows ? ['Price', 'Cost'] : []), 'Order Vendor', 'Invoice #', 'Qty Sold', 'Qty On Hand', 'Target Stock', 'Order Qty'];
        const dataRows = usesLowStock
            ? rows.map(row => [row.vendor, ...(includesCustomRows ? [row.sourceType === 'custom' ? row.sku || '' : ''] : []), row.product, ...(includesCustomRows ? [row.price || '', row.cost || ''] : []), row.sourceType === 'custom' ? '' : row.orderVendor, row.orderInvoice, row.onHand, ...salesColumns.map(column => row[column.key]), row.suggested])
            : rows.map(row => [row.vendor, ...(includesCustomRows ? [row.sourceType === 'custom' ? row.sku || '' : ''] : []), row.product, ...(includesCustomRows ? [row.price || '', row.cost || ''] : []), row.sourceType === 'custom' ? '' : row.orderVendor, row.orderInvoice, row.sold, row.onHand, row.target, row.suggested]);
        const csv = [headers, ...dataRows]
            .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(','))
            .join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function exportSuggestedOrderRows(rows, filename) {
        const csv = buildSuggestedOrderCsv(rows);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function buildSuggestedOrderCsv(rows) {
        const includesCustomRows = orderRowsIncludeCustom(rows);
        const headers = [...(includesCustomRows ? ['SKU'] : []), 'Name', 'Price', 'Cost', 'Qty'];
        return [headers, ...rows.map(row => [...(includesCustomRows ? [row.sourceType === 'custom' ? row.sku || '' : ''] : []), row.product, row.price || '', row.cost || '', row.suggested])]
            .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(','))
            .join('\r\n');
    }

    function buildSuggestedOrderCsvBlob(rows) {
        return new Blob([buildSuggestedOrderCsv(rows)], { type: 'text/csv;charset=utf-8;' });
    }

    function buildVendorOrderCsv(rows) {
        const includesCustomRows = orderRowsIncludeCustom(rows);
        const headers = [...(includesCustomRows ? ['SKU'] : []), 'Name', 'Price', 'Cost', 'Qty'];
        return [headers, ...rows.map(row => [...(includesCustomRows ? [row.sourceType === 'custom' ? row.sku || '' : ''] : []), row.product, row.price || '', row.cost || '', row.suggested])]
            .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(','))
            .join('\r\n');
    }

    function sanitizeFilePart(value, fallback) {
        const cleaned = String(value || '').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
        return cleaned || fallback;
    }

    function buildOrderDiscordAttachments(rows, storeName) {
        const datePart = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        const groups = new Map();

        rows.forEach(row => {
            const vendor = row.orderVendor || orderSourceInput.value.trim() || 'Unassigned Vendor';
            const invoice = row.orderInvoice || '';
            const key = `${vendor.toLowerCase()}::${invoice.toLowerCase()}`;
            if (!groups.has(key)) {
                groups.set(key, { vendor, invoice, rows: [] });
            }
            groups.get(key).rows.push(row);
        });

        return Array.from(groups.values()).map(group => {
            const vendorPart = sanitizeFilePart(group.vendor, 'Vendor');
            const invoicePart = group.invoice ? ` Invoice ${sanitizeFilePart(group.invoice, 'Number')}` : '';
            const storePart = sanitizeFilePart(storeName, 'Store');
            return {
                blob: new Blob([buildVendorOrderCsv(group.rows)], { type: 'text/csv;charset=utf-8;' }),
                name: `${vendorPart}${invoicePart} ${storePart} ${datePart}.csv`,
                vendor: group.vendor,
                invoice: group.invoice,
                rowCount: group.rows.length
            };
        });
    }

    function buildOrderVendorInvoiceText(rows) {
        const invoicesByVendor = new Map();

        rows.forEach(row => {
            const vendor = row.orderVendor || orderSourceInput.value.trim() || 'Unassigned Vendor';
            if (!vendor) {
                return;
            }
            if (!invoicesByVendor.has(vendor)) {
                invoicesByVendor.set(vendor, new Set());
            }
            if (row.orderInvoice) {
                invoicesByVendor.get(vendor).add(row.orderInvoice);
            }
        });

        return Array.from(invoicesByVendor.entries()).map(([vendor, invoices]) => {
            const invoiceText = Array.from(invoices).join(', ');
            return invoiceText ? `${vendor}: ${invoiceText}` : `${vendor}: No invoice number`;
        });
    }

    function readStoredJson(key, fallback) {
        try {
            const savedValue = localStorage.getItem(key);
            return savedValue ? JSON.parse(savedValue) : fallback;
        } catch (error) {
            return fallback;
        }
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function exportSettingsBackup() {
        const exportedAt = new Date();
        const datePart = exportedAt.toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        const backup = {
            app: 'Syncventory',
            exportedAt: exportedAt.toISOString(),
            stores: [...storeNames],
        discordWebhooks: { ...discordWebhooks },
        theme: loadTheme(),
        orderVendors: [...customOrderVendors],
        savedOrders: readStoredJson(orderProgressListStorageKey, { activeId: '', orders: [] }),
        savedWarehouseOrders: readStoredJson(warehouseProgressListStorageKey, { activeId: '', orders: [] })
        };
        const json = JSON.stringify(backup, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });

        downloadBlob(blob, `Syncventory Settings Backup ${datePart}.json`);
        settingsBackupStatus.textContent = `Backup downloaded ${exportedAt.toLocaleDateString()}.`;
        showNotice('Settings backup downloaded.');
    }

    function normalizeImportedSavedList(value, version) {
        if (!value || typeof value !== 'object' || !Array.isArray(value.orders)) {
            return { version, activeId: '', orders: [] };
        }

        return {
            version,
            activeId: String(value.activeId || ''),
            orders: value.orders.filter(order => order && typeof order === 'object')
        };
    }

    function normalizeImportedWebhooks(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return {};
        }

        return Object.entries(value).reduce((webhooks, [store, url]) => {
            const cleanStore = String(store || '').replace(/\s+/g, ' ').trim();
            const cleanUrl = String(url || '').trim();
            if (cleanStore && cleanUrl) {
                webhooks[cleanStore] = cleanUrl;
            }
            return webhooks;
        }, {});
    }

    function applySettingsBackup(backup) {
        if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
            throw new Error('The selected file is not a Syncventory settings backup.');
        }

        const hasWebhookBackup = Object.prototype.hasOwnProperty.call(backup, 'discordWebhooks');
        const importedWebhooks = hasWebhookBackup ? normalizeImportedWebhooks(backup.discordWebhooks) : {};
        const importedStores = Array.isArray(backup.stores) ? backup.stores : [];
        const restoredStores = uniqueStoreNames([
            ...importedStores,
            ...(hasWebhookBackup ? Object.keys(importedWebhooks) : [])
        ]);

        if (restoredStores.length) {
            storeNames = restoredStores;
            localStorage.setItem(storeStorageKey, JSON.stringify(storeNames));
        }

        if (hasWebhookBackup) {
            discordWebhooks = importedWebhooks;
            localStorage.setItem(discordWebhookStorageKey, JSON.stringify(discordWebhooks));
        }

        if (backup.theme === 'dark' || backup.theme === 'light') {
            applyTheme(backup.theme);
        }

        if (Array.isArray(backup.orderVendors)) {
            customOrderVendors = uniqueVendorNames(backup.orderVendors);
            saveCustomOrderVendors();
            hydrateOrderVendorDropdown();
        }

        if (backup.savedOrders && typeof backup.savedOrders === 'object') {
            writeSavedOrderList(normalizeImportedSavedList(backup.savedOrders, 2));
        }

        if (backup.savedWarehouseOrders && typeof backup.savedWarehouseOrders === 'object') {
            writeSavedWarehouseList(normalizeImportedSavedList(backup.savedWarehouseOrders, 1));
        }

        const selectedStore = getSelectedStoreName();
        renderStoreControls();
        if (!storeNames.some(store => store === selectedStore)) {
            setStoreName(storeNames[0] || '');
        } else {
            setStoreName(selectedStore);
        }
        updateOrderProgressControls();
        updateWarehouseProgressControls();
        if (currentMode === 'warehouseOrder') {
            renderWarehouseOrder();
        }
    }

    function importSettingsBackup(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) {
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const backup = JSON.parse(String(reader.result || '{}'));
                applySettingsBackup(backup);
                settingsBackupStatus.textContent = `Backup uploaded ${new Date().toLocaleDateString()}.`;
                showNotice('Settings backup uploaded.');
            } catch (error) {
                console.error(error);
                settingsBackupStatus.textContent = 'Could not upload that settings backup.';
                showNotice('Could not upload that settings backup.');
            } finally {
                importSettingsInput.value = '';
            }
        };
        reader.onerror = () => {
            settingsBackupStatus.textContent = 'Could not read that settings backup.';
            showNotice('Could not read that settings backup.');
            importSettingsInput.value = '';
        };
        reader.readAsText(file);
    }

    function importPackagedSettings() {
        const version = String(packagedSettings.version || '').trim();
        if (!version || localStorage.getItem(packagedSettingsVersionKey) === version) {
            return;
        }

        const packagedStores = Array.isArray(packagedSettings.stores) ? packagedSettings.stores : [];
        const packagedWebhooks = packagedSettings.discordWebhooks && typeof packagedSettings.discordWebhooks === 'object'
            ? packagedSettings.discordWebhooks
            : {};
        const savedStores = readStoredJson(storeStorageKey, []);
        const savedWebhooks = readStoredJson(discordWebhookStorageKey, {});
        const mergedStores = uniqueStoreNames([...packagedStores, ...savedStores]);
        const mergedWebhooks = { ...packagedWebhooks, ...savedWebhooks };

        localStorage.setItem(storeStorageKey, JSON.stringify(mergedStores));
        localStorage.setItem(discordWebhookStorageKey, JSON.stringify(mergedWebhooks));
        localStorage.setItem(packagedSettingsVersionKey, version);
    }

    function loadDiscordWebhooks() {
        const savedWebhooks = readStoredJson(discordWebhookStorageKey, {});
        if (savedWebhooks && typeof savedWebhooks === 'object' && !Array.isArray(savedWebhooks)) {
            return savedWebhooks;
        }

        return {};
    }

    function loadStoreNames(defaultNames) {
        try {
            const savedStores = readStoredJson(storeStorageKey, []);
            if (Array.isArray(savedStores) && savedStores.length) {
                return uniqueStoreNames(savedStores);
            }
        } catch (error) {
            // Fall back to the stores already in the page.
        }

        return uniqueStoreNames(defaultNames);
    }

    function uniqueStoreNames(stores) {
        const seen = new Set();
        const cleaned = [];

        stores.forEach(store => {
            const name = String(store || '').replace(/\s+/g, ' ').trim();
            const key = name.toLowerCase();
            if (name && !seen.has(key)) {
                seen.add(key);
                cleaned.push(name);
            }
        });

        return cleaned;
    }

    function uniqueVendorNames(vendors) {
        const seen = new Set();
        const cleaned = [];

        vendors.forEach(vendor => {
            const name = String(vendor || '').replace(/\s+/g, ' ').trim();
            const key = name.toLowerCase();
            if (name && !seen.has(key)) {
                seen.add(key);
                cleaned.push(name);
            }
        });

        return cleaned.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    function loadCustomOrderVendors() {
        return uniqueVendorNames(readStoredJson(orderVendorStorageKey, []));
    }

    function saveCustomOrderVendors() {
        localStorage.setItem(orderVendorStorageKey, JSON.stringify(customOrderVendors));
    }

    function getAllOrderVendorNames() {
        return uniqueVendorNames([...defaultOrderVendorNames, ...customOrderVendors]);
    }

    function hydrateOrderVendorDropdown(selectedValue = orderSourceInput.value) {
        const selected = String(selectedValue || '').replace(/\s+/g, ' ').trim();
        orderSourceInput.innerHTML = '';

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Select vendor';
        orderSourceInput.appendChild(placeholder);

        getAllOrderVendorNames().forEach(vendor => {
            const option = document.createElement('option');
            option.value = vendor;
            option.textContent = vendor;
            orderSourceInput.appendChild(option);
        });

        orderSourceInput.value = getAllOrderVendorNames().some(vendor => vendor.toLowerCase() === selected.toLowerCase())
            ? getAllOrderVendorNames().find(vendor => vendor.toLowerCase() === selected.toLowerCase())
            : '';
        populateOrderVendorSuggestions();
    }

    function addOrderVendor() {
        const vendor = newOrderVendorInput.value.replace(/\s+/g, ' ').trim();
        if (!vendor) {
            orderVendorStatus.textContent = 'Enter a vendor name first.';
            showNotice('Enter a vendor name first.');
            return;
        }

        const existing = getAllOrderVendorNames().find(name => name.toLowerCase() === vendor.toLowerCase());
        if (!existing) {
            customOrderVendors = uniqueVendorNames([...customOrderVendors, vendor]);
            saveCustomOrderVendors();
        }

        hydrateOrderVendorDropdown(existing || vendor);
        newOrderVendorInput.value = '';
        orderVendorStatus.textContent = `${existing || vendor} selected.`;

        if (currentMode === 'orderHelper') {
            renderOrderHelper();
            saveOrderProgress();
        }

        showNotice(existing ? `${existing} is already in the vendor list.` : `${vendor} added to Vendor Name.`);
    }

    function saveStoreNames() {
        localStorage.setItem(storeStorageKey, JSON.stringify(storeNames));
    }

    function loadTheme() {
        const savedTheme = localStorage.getItem(themeStorageKey);
        if (savedTheme === 'dark' || savedTheme === 'light') {
            return savedTheme;
        }

        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function applyTheme(theme) {
        const isDark = theme === 'dark';
        document.body.classList.toggle('dark-mode', isDark);
        if (themeToggle) {
            themeToggle.checked = isDark;
        }
        if (themeToggleText) {
            themeToggleText.textContent = isDark ? 'Dark mode' : 'Light mode';
        }
        localStorage.setItem(themeStorageKey, isDark ? 'dark' : 'light');
    }

    function renderStoreControls() {
        if (locations.length) {
            // Settings may change aliases or add/remove a destination.
            setInventoryLocations([]);
            processCurrentFile();
        } else {
            renderStoreButtons();
        }
        renderStoreManager();
        hydrateDiscordWebhookInputs();
        populateTransferStoreSelects();
        
    }

    function renderStoreButtons() {
        const selectedStore = storeInput.value;
        storeShortcuts.innerHTML = '';
        storeButtons = [];

        const extras = locations.filter(entry => !entry.store).map(entry => entry.label);
        [...storeNames, ...extras].forEach(store => {
            const button = document.createElement('button');
            button.className = 'store-btn';
            button.type = 'button';
            button.dataset.store = store;
            const location = locations.find(entry => entry.label === store);
            button.disabled = locations.length > 0 && !location;
            button.textContent = location && currentMode === 'negative'
                ? store + ' (' + location.negativeCount + ')' : store;
            if (location) button.title = location.source + ' · ' + location.negativeCount + ' negative';
            if (button.disabled) button.title = 'No quantities for this location in this CSV';
            button.classList.toggle('active', store === selectedStore);
            button.addEventListener('click', () => {
                setStoreName(store);
            });
            storeShortcuts.appendChild(button);
            storeButtons.push(button);
        });
    }

    function renderStoreManager() {
        storeManagerList.innerHTML = '';

        storeNames.forEach(store => {
            const item = document.createElement('div');
            item.className = 'store-manager-item';

            const name = document.createElement('span');
            name.textContent = store;

            const removeButton = document.createElement('button');
            removeButton.className = 'store-remove-btn';
            removeButton.type = 'button';
            removeButton.textContent = 'Remove';
            removeButton.addEventListener('click', () => {
                removeStore(store);
            });

            item.appendChild(name);
            item.appendChild(removeButton);
            storeManagerList.appendChild(item);
        });
    }

    function addStore() {
        const newStore = storeManagerInput.value.replace(/\s+/g, ' ').trim();

        if (!newStore) {
            showNotice('Enter a store name first.');
            return;
        }

        if (storeNames.some(store => store.toLowerCase() === newStore.toLowerCase())) {
            showNotice(`${newStore} is already in the store list.`);
            return;
        }

        storeNames = [...storeNames, newStore];
        saveStoreNames();
        storeManagerInput.value = '';
        renderStoreControls();
        setStoreName(newStore);
        showNotice(`${newStore} added.`);
    }

    function removeStore(storeName) {
        if (storeNames.length <= 1) {
            showNotice('Keep at least one store.');
            return;
        }

        const wasSelected = getSelectedStoreName() === storeName;
        storeNames = storeNames.filter(store => store !== storeName);
        delete discordWebhooks[storeName];
        saveStoreNames();
        localStorage.setItem(discordWebhookStorageKey, JSON.stringify(discordWebhooks));

        renderStoreControls();

        if (wasSelected) {
            setStoreName(storeNames[0] || '');
        }

        showNotice(`${storeName} removed.`);
    }

    function saveDiscordWebhooks() {
        const selectedStore = discordStoreSelect.value;
        const value = discordWebhookInput.value.trim();

        if (!selectedStore) {
            showNotice('Choose a store before saving Discord.');
            return;
        }

        if (value) {
            discordWebhooks[selectedStore] = value;
        } else {
            delete discordWebhooks[selectedStore];
        }

        localStorage.setItem(discordWebhookStorageKey, JSON.stringify(discordWebhooks));
        updateDiscordWebhookStatus();
        showNotice(value ? `${selectedStore} Discord URL saved.` : `${selectedStore} Discord URL removed.`);
    }

    function hydrateDiscordWebhookInputs() {
        discordStoreSelect.innerHTML = '';
        storeNames.forEach(store => {
            const option = document.createElement('option');
            option.value = store;
            option.textContent = store;
            discordStoreSelect.appendChild(option);
        });

        const selectedStore = getSelectedStoreName() || storeNames[0] || '';
        if (selectedStore) {
            discordStoreSelect.value = selectedStore;
        }

        populateNotifyStoreSelect(selectedStore);
        hydrateSelectedDiscordWebhook();
    }

    function populateNotifyStoreSelect(preferredStore = '') {
        const currentValues = getSelectedNotifyStores({ includeWarehouseOption: true });
        const selectableStores = storeNames.filter(store => normalizeOrderHeader(store) !== 'warehouse');
        notifyStoreSelect.innerHTML = '';

        const options = selectableStores.map(store => ({ value: store, label: store }));

        options.forEach(option => {
            const label = document.createElement('label');
            label.className = 'notify-store-option';

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = option.value;

            const span = document.createElement('span');
            span.textContent = option.label;

            label.appendChild(input);
            label.appendChild(span);
            notifyStoreSelect.appendChild(label);
        });

        const preferred = preferredStore && normalizeOrderHeader(preferredStore) !== 'warehouse'
            ? preferredStore
            : '';
        const validValues = new Set(options.map(option => option.value));
        const nextValues = currentValues.filter(value => validValues.has(value));

        if (!nextValues.length) {
            const fallback = preferred || selectableStores[0] || '';
            if (validValues.has(fallback)) {
                nextValues.push(fallback);
            }
        }

        notifyStoreSelect.querySelectorAll('input[type="checkbox"]').forEach(input => {
            input.checked = nextValues.includes(input.value);
        });
    }

    function getSelectedNotifyStores({ includeWarehouseOption = false } = {}) {
        return Array.from(notifyStoreSelect.querySelectorAll('input[type="checkbox"]:checked'))
            .map(input => input.value);
    }

    function hydrateSelectedDiscordWebhook() {
        const selectedStore = discordStoreSelect.value;
        discordWebhookInput.value = selectedStore ? (discordWebhooks[selectedStore] || '') : '';
        updateDiscordWebhookStatus();
    }

    function updateDiscordWebhookStatus() {
        const selectedStore = discordStoreSelect.value;
        const configuredCount = storeNames.filter(store => discordWebhooks[store]).length;
        const totalCount = storeNames.length;
        const selectedReady = Boolean(selectedStore && discordWebhooks[selectedStore]);
        const selectedText = selectedStore ? `${selectedStore} is ${selectedReady ? 'saved' : 'not saved yet'}.` : 'No store selected.';

        discordStoreStatus.textContent = `${configuredCount}/${totalCount} stores saved. ${selectedText}`;
        discordStoreStatus.classList.toggle('ready', selectedReady);
    }

    function syncDiscordStoreSelect(storeName) {
        if (!storeName || !storeNames.includes(storeName)) {
            return;
        }

        discordStoreSelect.value = storeName;
        if (normalizeOrderHeader(storeName) !== 'warehouse') {
            const hasSelections = getSelectedNotifyStores({ includeWarehouseOption: true }).length > 0;
            if (!hasSelections) {
                populateNotifyStoreSelect(storeName);
            }
        }
        hydrateSelectedDiscordWebhook();
    }

    function getSelectedStoreName() {
        const typedStore = storeInput.value.trim();
        return storeNames.find(store => store.toLowerCase() === typedStore.toLowerCase()) || '';
    }

    function managerNotesInput(mode) {
        switch (mode) {
            case 'negative': return reportManagerNotesInput;
            case 'allByCategory': return fullManagerNotesInput;
            case 'orderHelper': return orderManagerNotesInput;
            case 'transferHelper': return transferManagerNotesInput;
            case 'warehouseOrder': return warehouseManagerNotesInput;
        }
    }

    function getManagerNotes(mode = currentMode) {
        return managerNotesInput(mode)?.value.trim() || '';
    }

    function appendManagerNotes(content, notes = getManagerNotes()) {
        return notes ? `${content}\n\nManager Notes:\n${notes}` : content;
    }

    function getReportFileName(storeName, extension = 'pdf', mode = currentMode) {
        const datePart = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        const reportName = mode === 'orderHelper'
            ? 'Order Helper'
            : mode === 'allByCategory'
                ? 'Full Inventory'
                : 'Negative Stock Report';
        return `${reportName} ${storeName} ${datePart}.${extension}`;
    }

    function getDiscordSendUrl(webhookUrl) {
        const encodedWebhook = encodeURIComponent(webhookUrl);
        const hostName = window.location.hostname;
        const isPrivateNetworkHost = /^(127\.0\.0\.1|localhost)$/i.test(hostName)
            || /^10\./.test(hostName)
            || /^192\.168\./.test(hostName)
            || /^172\.(1[6-9]|2\d|3[01])\./.test(hostName);
        const isLocalHelperPage = /^https?:$/.test(window.location.protocol)
            && (isPrivateNetworkHost || window.location.port === '3867');

        if (isLocalHelperPage) {
            return `${window.location.origin}/send-discord?webhook=${encodedWebhook}`;
        }

        return webhookUrl;
    }

    function isDiscordWebhookUrl(value) {
        return /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/i.test(value || '');
    }

    async function sendDiscordFormData(webhookUrl, formData, signal) {
        if (!isDiscordWebhookUrl(webhookUrl)) {
            throw new Error('Saved webhook URL is not a Discord webhook URL.');
        }

        const targetUrl = getDiscordSendUrl(webhookUrl);
        const isDirectDiscordSend = targetUrl === webhookUrl;
        const requestOptions = {
            method: 'POST',
            body: formData
        };

        if (signal) {
            requestOptions.signal = signal;
        }

        if (isDirectDiscordSend) {
            requestOptions.mode = 'no-cors';
            await fetch(targetUrl, requestOptions);
            return { ok: true, direct: true };
        }

        const response = await fetch(targetUrl, requestOptions);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.ok === false) {
            throw new Error(result.details || result.error || `Send helper returned ${response.status}.`);
        }

        return result;
    }

    async function testSelectedDiscordWebhook() {
        const selectedStore = discordStoreSelect.value;
        const webhookUrl = discordWebhookInput.value.trim() || (selectedStore ? discordWebhooks[selectedStore] : '');

        if (!selectedStore) {
            showNotice('Choose a store before testing Discord.');
            return;
        }
        if (!webhookUrl) {
            showNotice(`Add a Discord webhook URL for ${selectedStore} first.`);
            return;
        }

        const originalText = testDiscordBtn.textContent;
        testDiscordBtn.disabled = true;
        testDiscordBtn.textContent = 'Testing...';

        try {
            const formData = new FormData();
            formData.append('payload_json', JSON.stringify({
                content: `Syncventory webhook test for ${selectedStore}.\n\nThis is only a connection check. No action is needed.`
            }));

            await sendDiscordFormData(webhookUrl, formData);

            showNotice(`Test message sent to ${selectedStore}.`);
        } catch (error) {
            console.error(error);
            showNotice(`Discord test failed. ${error.message || 'Check the webhook URL.'}`);
        } finally {
            testDiscordBtn.disabled = false;
            testDiscordBtn.textContent = originalText;
        }
    }

    async function notifyPickupReady() {
        const notifyChoices = getSelectedNotifyStores({ includeWarehouseOption: true });
        const targetsByStore = new Map();

        notifyChoices.forEach(store => {
            targetsByStore.set(store, {
                store,
                webhookUrl: discordWebhooks[store],
                rows: currentMode === 'warehouseOrder' ? getWarehouseStoreOrderRows(store) : []
            });
        });

        const targets = Array.from(targetsByStore.values());
        const sendableTargets = targets.filter(target => target.webhookUrl);
        const missingTargets = targets.filter(target => !target.webhookUrl);
        const selectedPickup = 'Airport';

        if (!targets.length) {
            showNotice('Choose at least one store to notify.');
            return;
        }
        if (!sendableTargets.length) {
            showNotice(`Add a Discord webhook URL for ${missingTargets.map(target => target.store).join(', ')} first.`);
            return;
        }

        const originalText = notifyPickupBtn.textContent;
        notifyPickupBtn.disabled = true;
        notifyPickupBtn.textContent = 'Sending...';

        const failedTargets = [];
        await Promise.all(sendableTargets.map(async (target) => {
            try {
                const formData = new FormData();
                formData.append('payload_json', JSON.stringify({
                    content: `${target.store},\n\nOrders are ready for pickup at ${selectedPickup}. Please coordinate pickup timing and receive the order in the system once it arrives at your store.`
                }));
                await sendDiscordFormData(target.webhookUrl, formData);
            } catch (error) {
                console.error(error);
                failedTargets.push(target.store);
            }
        }));

        const parts = [`Pickup notice sent to ${sendableTargets.length - failedTargets.length} store(s).`];
        if (missingTargets.length) {
            parts.push(`Missing webhook: ${missingTargets.map(target => target.store).join(', ')}.`);
        }
        if (failedTargets.length) {
            parts.push(`Failed: ${failedTargets.join(', ')}.`);
        }
        showNotice(parts.join(' '));
        notifyPickupBtn.disabled = false;
        notifyPickupBtn.textContent = originalText;
    }

    function getLocalServerUrl(path) {
        const isLocalHelperPage = /^https?:$/.test(window.location.protocol)
            && /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(window.location.host);

        return isLocalHelperPage ? path : `http://127.0.0.1:3867${path}`;
    }

    function sendServerHeartbeat() {
        fetch(getLocalServerUrl('/heartbeat'), {
            method: 'POST',
            keepalive: true
        }).catch(() => {
            // The app can still run from file mode; heartbeat only controls the local helper server.
        });
    }

    function setServerStatus(message, state = '') {
        serverStatusText.textContent = message;
        serverStatusText.classList.toggle('ready', state === 'ready');
        serverStatusText.classList.toggle('error', state === 'error');
    }

    function wait(milliseconds) {
        return new Promise(resolve => window.setTimeout(resolve, milliseconds));
    }

    async function fetchLocalHelper(path, options = {}) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), options.timeout || 4000);

        try {
            return await fetch(getLocalServerUrl(path), {
                ...options,
                signal: controller.signal
            });
        } finally {
            window.clearTimeout(timeout);
        }
    }

    async function checkLocalHelperStatus({ silent = false } = {}) {
        if (!silent) {
            checkServerBtn.disabled = true;
            setServerStatus('Checking helper...');
        }

        try {
            const response = await fetchLocalHelper('/health', { method: 'GET', cache: 'no-store', timeout: 3000 });
            const result = await response.json().catch(() => ({}));

            if (!response.ok || result.ok === false) {
                throw new Error(result.error || `Helper returned ${response.status}.`);
            }

            setServerStatus(`Helper is running on port ${result.port || '3867'}.`, 'ready');
            return true;
        } catch (error) {
            console.error(error);
            setServerStatus('Helper is not responding. Use Restart Helper if it is available, or reopen Syncventory with the desktop shortcut.', 'error');
            return false;
        } finally {
            checkServerBtn.disabled = false;
        }
    }

    async function restartLocalHelper() {
        const originalText = restartServerBtn.textContent;
        restartServerBtn.disabled = true;
        checkServerBtn.disabled = true;
        restartServerBtn.textContent = 'Restarting...';
        setServerStatus('Restarting helper...');

        try {
            const response = await fetchLocalHelper('/restart', { method: 'POST', timeout: 3000 });
            const result = await response.json().catch(() => ({}));

            if (!response.ok || result.ok === false) {
                throw new Error(result.error || `Helper returned ${response.status}.`);
            }

            for (let attempt = 0; attempt < 20; attempt += 1) {
                await wait(500);
                if (await checkLocalHelperStatus({ silent: true })) {
                    showNotice('Local helper restarted.');
                    return;
                }
            }

            throw new Error('Restart was requested, but the helper did not come back online yet.');
        } catch (error) {
            console.error(error);
            setServerStatus('Restart failed. Reopen Syncventory with the desktop shortcut to start the helper again.', 'error');
            showNotice('Local helper restart failed.');
        } finally {
            restartServerBtn.disabled = false;
            checkServerBtn.disabled = false;
            restartServerBtn.textContent = originalText;
        }
    }

    function escapePdfText(value) {
        return String(value ?? '')
            .replace(/\\/g, '\\\\')
            .replace(/\(/g, '\\(')
            .replace(/\)/g, '\\)')
            .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '');
    }

    function wrapText(text, maxLength) {
        const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ');
        const lines = [];
        let current = '';

        words.forEach(word => {
            if (!word) return;
            const next = current ? `${current} ${word}` : word;
            if (next.length > maxLength && current) {
                lines.push(current);
                current = word;
            } else if (word.length > maxLength) {
                lines.push(word.slice(0, maxLength));
                current = word.slice(maxLength);
            } else {
                current = next;
            }
        });

        if (current) {
            lines.push(current);
        }

        return lines.length ? lines : [''];
    }

    function createPdfBlob(pages, pageWidth, pageHeight) {
        const objects = [];
        objects.push('<< /Type /Catalog /Pages 2 0 R >>');
        objects.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
        pages.forEach((pageCommands, index) => {
            const pageObjNumber = 3 + index * 2;
            const contentObjNumber = pageObjNumber + 1;
            objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> >> >> /Contents ${contentObjNumber} 0 R >>`);
            objects.push(`<< /Length ${pageCommands.length} >>\nstream\n${pageCommands}\nendstream`);
        });

        let pdf = '%PDF-1.4\n';
        const offsets = [0];
        objects.forEach((object, index) => {
            offsets.push(pdf.length);
            pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
        });
        const xrefOffset = pdf.length;
        pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
        offsets.slice(1).forEach(offset => {
            pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
        });
        pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

        return new Blob([pdf], { type: 'application/pdf' });
    }

    function buildOrderDiscordPdfBlob(storeName) {
        const visibleRows = getVisibleOrderRows();
        const usesLowStock = orderRowsUseLowStock(visibleRows);
        const dateText = new Date().toLocaleDateString();
        const pageWidth = 612;
        const pageHeight = 792;
        const margin = 12;
        const tableWidth = pageWidth - (margin * 2);
        const salesColumns = getVisibleOrderSalesColumns();
        const lowStockSalesColumnWidth = 40;
        const lowStockProductWidth = 208;
        const lowStockFixedWidth = 104 + lowStockProductWidth + 42 + (salesColumns.length * lowStockSalesColumnWidth);
        const columns = usesLowStock
            ? [
                { label: 'CATEGORY', width: 104 },
                { label: 'PRODUCT', width: lowStockProductWidth },
                { label: 'QTY', width: 42 },
                ...salesColumns.map(column => ({ label: column.shortLabel, width: lowStockSalesColumnWidth })),
                { label: 'ORDER QTY', width: tableWidth - lowStockFixedWidth }
            ]
            : [
                { label: 'VENDOR', width: 100 },
                { label: 'PRODUCT', width: 242 },
                { label: 'SOLD', width: 48 },
                { label: 'ON HAND', width: 62 },
                { label: 'TARGET', width: 58 },
                { label: 'ORDER QTY', width: tableWidth - 100 - 242 - 48 - 62 - 58 }
            ];
        const columnPositions = [];
        let nextX = margin;
        columns.forEach(column => {
            columnPositions.push(nextX);
            nextX += column.width;
        });
        const pages = [];
        let commands = [];
        let y = pageHeight - margin;

        function addText(text, x, textY, size, bold = false, color = '0 0 0 rg') {
            commands.push(color);
            commands.push('BT');
            commands.push(`/${bold ? 'F2' : 'F1'} ${size} Tf`);
            commands.push(`1 0 0 1 ${x.toFixed(2)} ${textY.toFixed(2)} Tm`);
            commands.push(`(${escapePdfText(text)}) Tj`);
            commands.push('ET');
        }

        function drawLine(x1, y1, x2, y2, color = '0.74 0.74 0.74 RG') {
            commands.push(color);
            commands.push('0.6 w');
            commands.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
        }

        function drawCell(x, topY, width, height, fillColor = '1 1 1 rg') {
            const bottomY = topY - height;
            commands.push(fillColor);
            commands.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
            commands.push('0.78 0.78 0.78 RG');
            commands.push('0.55 w');
            commands.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`);
        }

        function addWrappedText(lines, x, topY, size, bold = false, color = '0 0 0 rg') {
            lines.forEach((line, index) => {
                addText(line, x, topY - 14 - (index * (size + 2)), size, bold, color);
            });
        }

        function drawPageHeader() {
            addText('Order Helper', margin, pageHeight - 26, 20, true);
            addText(storeName, margin, pageHeight - 46, 10);
            addText(dateText, margin, pageHeight - 62, 10);
            drawLine(margin, pageHeight - 74, pageWidth - margin, pageHeight - 74);
            y = pageHeight - 92;
        }

        function drawTableHeader() {
            const headerHeight = 28;
            columns.forEach((column, index) => {
                const x = columnPositions[index];
                drawCell(x, y, column.width, headerHeight, '0.98 0.98 0.98 rg');
                addText(column.label, x + 6, y - 18, 9, true, '0.04 0.10 0.16 rg');
            });
            y -= headerHeight;
        }

        function startPage() {
            commands = [];
            drawPageHeader();
            drawTableHeader();
        }

        function finishPage() {
            pages.push(commands.join('\n'));
        }

        function ensureRowSpace(rowHeight) {
            if (y - rowHeight < margin + 24) {
                finishPage();
                startPage();
            }
        }

        function drawRow(row) {
            const vendorLines = wrapText(row.vendor, Math.floor((columns[0].width - 12) / 5.2));
            const productLines = wrapText(row.product, Math.floor((columns[1].width - 12) / 5.2));
            const rowHeight = Math.max(36, 18 + (Math.max(vendorLines.length, productLines.length, 1) * 10));
            const fill = row.suggested > 0 ? '1 0.98 0.90 rg' : '1 1 1 rg';
            const numericCells = usesLowStock
                ? [row.onHand, ...salesColumns.map(column => row[column.key]), row.suggested]
                : [row.sold, row.onHand, row.target, row.suggested];

            ensureRowSpace(rowHeight);

            columns.forEach((column, index) => {
                drawCell(columnPositions[index], y, column.width, rowHeight, fill);
            });

            addWrappedText(vendorLines, columnPositions[0] + 6, y, 7.5);
            addWrappedText(productLines, columnPositions[1] + 6, y, 7.5);
            numericCells.forEach((value, index) => {
                const isOrderQty = index === numericCells.length - 1;
                addText(
                    formatOrderQty(value),
                    columnPositions[index + 2] + 8,
                    y - 16,
                    isOrderQty ? 9 : 8,
                    isOrderQty,
                    isOrderQty && row.suggested > 0 ? '0.08 0.42 0.25 rg' : '0 0 0 rg'
                );
            });

            y -= rowHeight;
        }

        startPage();
        visibleRows.forEach(drawRow);
        finishPage();

        return createPdfBlob(pages, pageWidth, pageHeight);
    }

    function buildDiscordPdfBlob(report, storeName, unfilteredRows = null) {
        if (report.mode === 'orderHelper') {
            return buildOrderDiscordPdfBlob(storeName);
        }

        const visibleRows = unfilteredRows ?? getFilteredRows(report, selectedCategory, searchTerm).rows;
        const dateText = new Date().toLocaleDateString();
        const titleText = report.mode === 'allByCategory' ? 'Full Inventory Report' : getNegativeStockReportTitle();
        const pageWidth = 612;
        const pageHeight = 792;
        const margin = 12;
        const tableWidth = pageWidth - (margin * 2);
        const columns = [
            { label: 'BARCODE', width: 120, align: 'left' },
            { label: 'PRODUCT NAME', width: 310, align: 'left' },
            { label: 'QTY', width: 38, align: 'center' },
            { label: 'RECOUNT', width: tableWidth - 120 - 310 - 38, align: 'left' }
        ];
        const columnPositions = [];
        let nextX = margin;
        columns.forEach(column => {
            columnPositions.push(nextX);
            nextX += column.width;
        });

        const barcodeIndexes = report.headers.map((h, i) => InventoryBarcodes.isBarcodeHeader(h) ? i : -1).filter(i => i !== -1);
        const productIndex = report.productNameIndex;
        const qtyIndex = report.quantityIndex;
        const pages = [];
        let commands = [];
        let y = pageHeight - margin;

        function cellValue(row, index) {
            return index === -1 ? '' : String(row[index] ?? '').trim();
        }

        function addText(text, x, textY, size, bold = false, color = '0 0 0 rg') {
            commands.push(color);
            commands.push('BT');
            commands.push(`/${bold ? 'F2' : 'F1'} ${size} Tf`);
            commands.push(`1 0 0 1 ${x.toFixed(2)} ${textY.toFixed(2)} Tm`);
            commands.push(`(${escapePdfText(text)}) Tj`);
            commands.push('ET');
        }

        function drawLine(x1, y1, x2, y2, color = '0.74 0.74 0.74 RG') {
            commands.push(color);
            commands.push('0.6 w');
            commands.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
        }

        function drawCell(x, topY, width, height, fillColor = '1 1 1 rg') {
            const bottomY = topY - height;
            commands.push(fillColor);
            commands.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
            commands.push('0.78 0.78 0.78 RG');
            commands.push('0.55 w');
            commands.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`);
        }

        function addWrappedText(lines, x, topY, size, bold = false, color = '0 0 0 rg') {
            lines.forEach((line, index) => {
                addText(line, x, topY - 14 - (index * (size + 2)), size, bold, color);
            });
        }

        function drawPageHeader() {
            addText(titleText, margin, pageHeight - 26, 20, true);
            addText(storeName, margin, pageHeight - 46, 10);
            addText(dateText, margin, pageHeight - 62, 10);
            drawLine(margin, pageHeight - 74, pageWidth - margin, pageHeight - 74);
            y = pageHeight - 92;
        }

        function drawTableHeader() {
            const headerHeight = 28;
            columns.forEach((column, index) => {
                const x = columnPositions[index];
                drawCell(x, y, column.width, headerHeight, '0.98 0.98 0.98 rg');
                addText(column.label, x + 6, y - 18, 10, true, '0.04 0.10 0.16 rg');
            });
            y -= headerHeight;
        }

        function startPage() {
            commands = [];
            drawPageHeader();
            drawTableHeader();
        }

        function finishPage() {
            pages.push(commands.join('\n'));
        }

        function ensureRowSpace(rowHeight) {
            if (y - rowHeight < margin + 24) {
                finishPage();
                startPage();
            }
        }

        function drawRow(row) {
            const barcodeValues = InventoryBarcodes.values(row, barcodeIndexes);
            const product = productIndex === -1
                ? row.filter((_, i) => !InventoryBarcodes.isIdentifierHeader(report.headers[i]) && !barcodeIndexes.includes(i) && i !== report.categoryIndex).join(' | ')
                : cellValue(row, productIndex);
            const productLines = wrapText(product, Math.floor((columns[1].width - 12) / 5.2));
            const qty = cellValue(row, qtyIndex);
            const rowHeight = Math.max(36, 18 + Math.max(productLines.length, 1) * 10, barcodeValues.length * 38 + 6);
            ensureRowSpace(rowHeight);
            columns.forEach((column, index) => drawCell(columnPositions[index], y, column.width, rowHeight));
            barcodeValues.forEach((value, index) => {
                const encoded = InventoryBarcodes.encode(value);
                const top = y - 4 - index * 38;
                if (encoded) {
                    const scale = Math.min(0.7937, (columns[0].width - 10) / encoded.modules);
                    const left = columnPositions[0] + 5;
                    for (const bar of encoded.path.matchAll(/M(\d+) 0h(\d+)v40h-\d+z/g)) {
                        commands.push('0 0 0 rg');
                        commands.push(`${(left + Number(bar[1]) * scale).toFixed(3)} ${(top - 24).toFixed(2)} ${(Number(bar[2]) * scale).toFixed(3)} 24 re f`);
                    }
                }
                addText(value, columnPositions[0] + 5, top - 32, 7);
            });
            addWrappedText(productLines, columnPositions[1] + 6, y, 7.5);
            const qtyNumber = parseNumber(qty);
            const qtyColor = Number.isFinite(qtyNumber) && qtyNumber < 0 ? '0.75 0 0 rg' : '0 0 0 rg';
            addText(qty, columnPositions[2] + 9, y - 16, 9, true, qtyColor);
            y -= rowHeight;
        }

        startPage();
        visibleRows.forEach(drawRow);
        finishPage();

        return createPdfBlob(pages, pageWidth, pageHeight);
    }

    async function sendCurrentReportToDiscord() {
        if (!lastReport) {
            showNotice('Load a CSV before sending to Discord.');
            return;
        }

        const isTransferHelperReport = lastReport.mode === 'transferHelper';
        const isWarehouseOrderReport = lastReport.mode === 'warehouseOrder';
        
        const warehouseTransferOnlyMode = isWarehouseOrderReport && warehouseTransferOnly.checked;
        const storeName = isTransferHelperReport
            ? transferToStore.value
            : isWarehouseOrderReport
                ? 'Warehouse'
                : (getSelectedStoreName());
        if (!storeName) {
            showNotice((isTransferHelperReport) ? 'Choose the store before sending to Discord.' : 'Pick a store shortcut before sending to Discord.');
            return;
        }

        const warehouseStoreName = storeNames.find(store => normalizeOrderHeader(store) === 'warehouse') || 'Warehouse';
        const webhookUrl = (isTransferHelperReport || isWarehouseOrderReport) ? discordWebhooks[warehouseStoreName] : discordWebhooks[storeName];
        if (!webhookUrl) {
            showNotice((isTransferHelperReport || isWarehouseOrderReport)
                ? `Add the Discord webhook URL for ${warehouseStoreName} first.`
                : `Add the Discord webhook URL for ${storeName} first.`);
            setMenuOpen(true);
            return;
        }
        const transferNotificationWebhookUrl = isTransferHelperReport && storeName !== warehouseStoreName
            ? discordWebhooks[storeName]
            : '';
        if (isTransferHelperReport && storeName !== warehouseStoreName && !transferNotificationWebhookUrl) {
            showNotice(`Add the Discord webhook URL for ${storeName} first so the store can get the transfer notice.`);
            setMenuOpen(true);
            return;
        }

        const isOrderHelperReport = lastReport.mode === 'orderHelper';
        const orderRowsForDiscord = isOrderHelperReport
            ? sortOrderRows(getVisibleOrderRows().filter(row => row.suggested > 0))
            : [];
        const transferRowsForDiscord = isTransferHelperReport
            ? getSelectedTransferRows().sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }))
            : [];
        const warehouseRowsForDiscord = isWarehouseOrderReport
            ? getSelectedWarehouseRows().sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }))
            : [];
        const warehouseTotalRowsForDiscord = isWarehouseOrderReport
            ? getSelectedWarehouseTotalRows().sort((a, b) => a.product.localeCompare(b.product, undefined, { numeric: true, sensitivity: 'base' }))
            : [];
        
        const selectedWarehouseStores = isWarehouseOrderReport
            ? getWarehouseStoreList().filter(store => warehouseSelectedStores.has(store))
            : [];
        const warehouseStoreTargets = isWarehouseOrderReport
            ? selectedWarehouseStores.map(store => ({
                store,
                rows: getWarehouseStoreOrderRows(store, warehouseRowsForDiscord)
            })).filter(target => target.rows.length > 0)
            : [];
        const warehouseTransferRowCount = warehouseStoreTargets.reduce((sum, target) => sum + target.rows.length, 0);
        const visibleRowCount = isOrderHelperReport
            ? orderRowsForDiscord.length
            : isTransferHelperReport
                ? transferRowsForDiscord.length
                : isWarehouseOrderReport
                    ? (warehouseTransferOnlyMode ? warehouseTransferRowCount : warehouseTotalRowsForDiscord.length)
                    : (getVisibleRowCount(lastReport));
        if (!visibleRowCount) {
            showNotice(isOrderHelperReport
                ? 'There are no order rows to send.'
                : isTransferHelperReport
                    ? 'Add transfer qty before sending to Discord.'
                    : isWarehouseOrderReport
                        ? warehouseTransferOnlyMode
                            ? 'Add store order qty before sending Transfer Only to Discord.'
                            : 'Add total order qty before sending to Discord.'
                        : ('There are no visible rows to send.'));
            return;
        }
        if (isOrderHelperReport) {
            const confirmed = await showConfirmDialog('Are you sure all items ordered have the correct vendor name and invoice number before sending to Discord?');
            if (!confirmed) {
                showNotice('Discord send canceled.');
                return;
            }
        }
        let timeoutId = null;

        try {
            sendDiscordBtn.disabled = true;
            sendDiscordBtn.textContent = 'Sending...';
            transferSendBtn.disabled = true;
            transferSendBtn.textContent = 'Sending...';
            warehouseDiscordBtn.disabled = true;
            warehouseDiscordBtn.textContent = 'Sending...';
            
            

            const reportLabel = getReportLabel(lastReport.mode);
            let content;
            if (lastReport.mode === 'orderHelper') {
                const vendorInvoices = buildOrderVendorInvoiceText(orderRowsForDiscord);
                content = [
                    `Date: ${new Date().toLocaleDateString()}`,
                    `Store: ${storeName}`,
                    vendorInvoices.length ? `Invoices:\n${vendorInvoices.join('\n')}` : ''
                ].filter(Boolean).join('\n');
            } else if (lastReport.mode === 'transferHelper') {
                const categoryText = transferCategoryFilter.value ? `\nCategory: ${transferCategoryFilter.value}` : '';
                const searchText = transferSearchInput.value.trim() ? `\nSearch: ${transferSearchInput.value.trim()}` : '';
                content = `**Transfer Helper**\nFrom: ${transferFromStore.value}\nTo: ${transferToStore.value}\nDate: ${new Date().toLocaleDateString()}\nItems: ${visibleRowCount}${categoryText}${searchText}`;
            } else if (lastReport.mode === 'warehouseOrder') {
                const categoryText = warehouseCategoryFilter.value ? `\nCategory: ${warehouseCategoryFilter.value}` : '';
                const searchText = warehouseSearchInput.value.trim() ? `\nSearch: ${warehouseSearchInput.value.trim()}` : '';
                const vendorText = warehouseVendorInput.value.trim() ? `\nVendor: ${warehouseVendorInput.value.trim()}` : '';
                const invoiceText = warehouseInvoiceInput.value.trim() ? `\nInvoice: ${warehouseInvoiceInput.value.trim()}` : '';
                const transferStoresText = warehouseStoreTargets.length
                    ? warehouseStoreTargets.map(target => target.store).join(', ')
                    : 'Selected stores';
                if (warehouseTransferOnlyMode) {
                    content = `**Store Transfers**\nDate: ${new Date().toLocaleDateString()}\nTransfer For: ${transferStoresText}`;
                } else {
                    content = `**Store Transfers**\nDate: ${new Date().toLocaleDateString()}${vendorText}${invoiceText}\nTransfer stores: ${transferStoresText}${categoryText}${searchText}`;
                }
            } else {
                const categoryText = lastReport.mode === 'allByCategory' && selectedCategory !== '__all__'
                    ? `\nCategory: ${selectedCategory}`
                    : '';
                const inventorySearchText = searchTerm ? `\nSearch: ${searchTerm}` : '';
                const inventoryTitle = lastReport.mode === 'negative' ? getNegativeStockReportTitle() : reportLabel;
                const rowText = lastReport.mode === 'negative' ? '' : `\nRows: ${visibleRowCount}`;
                content = `**${inventoryTitle}**\nStore: ${storeName}\nDate: ${new Date().toLocaleDateString()}${rowText}${categoryText}${inventorySearchText}`;
            }
            const sentMode = lastReport.mode;
            const managerNotes = getManagerNotes(sentMode);
            const attachments = isOrderHelperReport
                ? buildOrderDiscordAttachments(orderRowsForDiscord, storeName)
                : isTransferHelperReport
                    ? [buildTransferDiscordAttachment(transferRowsForDiscord)]
                    : isWarehouseOrderReport
                        ? (warehouseTransferOnlyMode ? [] : [buildWarehouseDiscordAttachment(warehouseTotalRowsForDiscord, warehouseStoreName, 'purchaseOrder')])
                        : ([{
                        blob: buildDiscordPdfBlob(lastReport, storeName),
                        name: getReportFileName(storeName, 'pdf', lastReport.mode)
                    }]);
            const controller = new AbortController();
            timeoutId = window.setTimeout(() => controller.abort(), 20000);

            const postDiscord = async (targetWebhookUrl, targetContent, targetAttachments = []) => {
                const targetFormData = new FormData();
                targetFormData.append('payload_json', JSON.stringify({ content: targetContent }));
                targetAttachments.forEach((attachment, index) => {
                    targetFormData.append(`files[${index}]`, attachment.blob, attachment.name);
                });

                await sendDiscordFormData(targetWebhookUrl, targetFormData, controller.signal);
            };

            if (isOrderHelperReport) {
                for (const attachment of attachments) {
                    const invoiceText = attachment.invoice ? `\nInvoice #: ${attachment.invoice}` : '';
                    const targetContent = `**New Purchase Order**\nDate: ${new Date().toLocaleDateString()}\nStore: ${storeName}\nVendor: ${attachment.vendor || 'Unassigned Vendor'}${invoiceText}`;
                    await postDiscord(webhookUrl, appendManagerNotes(targetContent, managerNotes), [attachment]);
                }
            } else if (isWarehouseOrderReport && warehouseTransferOnlyMode) {
                for (const target of warehouseStoreTargets) {
                    const transferNumber = buildWarehouseTransferNumber(target.store);
                    const targetContent = `**Store Transfers**\nDate: ${new Date().toLocaleDateString()}\nTransfer For: ${target.store}\nInvoice #: ${transferNumber}`;
                    await postDiscord(webhookUrl, appendManagerNotes(targetContent, managerNotes), [buildWarehouseDiscordAttachment(target.rows, target.store, 'transfer', transferNumber)]);
                }
            } else if (isWarehouseOrderReport) {
                await postDiscord(webhookUrl, appendManagerNotes(content, managerNotes), attachments);
                for (const target of warehouseStoreTargets) {
                    const transferNumber = buildWarehouseTransferNumber(target.store);
                    const targetContent = `**Store Transfers**\nDate: ${new Date().toLocaleDateString()}\nTransfer For: ${target.store}\nInvoice #: ${transferNumber}`;
                    await postDiscord(webhookUrl, appendManagerNotes(targetContent, managerNotes), [buildWarehouseDiscordAttachment(target.rows, target.store, 'transfer', transferNumber)]);
                }
            } else {
                await postDiscord(webhookUrl, appendManagerNotes(content, managerNotes), attachments);
            }
            if (isTransferHelperReport && transferNotificationWebhookUrl && transferNotificationWebhookUrl !== webhookUrl) {
                const notice = `${storeName},\n\nA warehouse transfer has been submitted for your location. Please coordinate with the warehouse manager regarding pickup availability and timing. Once the order arrives at your store, make sure it is received in the system.`;
                await postDiscord(transferNotificationWebhookUrl, appendManagerNotes(notice, managerNotes));
            }
            // Keep negative notes across sends. Don't erase edits made while a send was pending.
            if (sentMode !== 'negative' && getManagerNotes(sentMode) === managerNotes) {
                managerNotesInput(sentMode).value = '';
            }
            if (isWarehouseOrderReport) {
                showNotice(warehouseTransferOnlyMode
                    ? `Sent ${warehouseStoreTargets.length} transfer CSV file(s) to ${warehouseStoreName}.`
                    : `Sent purchase order CSV plus ${warehouseStoreTargets.length} transfer CSV file(s) to ${warehouseStoreName}.`);
            } else {
                showNotice(isOrderHelperReport
                    ? `Sent ${attachments.length} vendor CSV file(s) to ${storeName} Discord.`
                    : isTransferHelperReport
                        ? `Sent transfer CSV to ${warehouseStoreName} Discord and notified ${storeName}.`
                        : `Sent ${visibleRowCount} row(s) to ${storeName} Discord.`);
            }
        } catch (error) {
            console.error(error);
            const helperOffline = error instanceof TypeError || /failed to fetch|network/i.test(error.message || '');
            const timeoutMessage = error.name === 'AbortError'
                ? 'Discord send timed out. Check the webhook URL and internet connection.'
                : helperOffline
                    ? 'Discord send failed because the local helper is not responding. Open the side menu and use Check Helper or Restart Helper.'
                : `Discord send failed. ${error.message || 'Open the app with the launcher and check the webhook URL.'}`;
            showNotice(timeoutMessage);
        } finally {
            if (timeoutId) {
                window.clearTimeout(timeoutId);
            }
            sendDiscordBtn.disabled = getVisibleRowCount(lastReport) === 0;
            transferSendBtn.disabled = currentMode !== 'transferHelper' || getSelectedTransferRows().length === 0;
            warehouseDiscordBtn.disabled = currentMode !== 'warehouseOrder'
                || (warehouseTransferOnly.checked ? getSelectedWarehouseRows().length === 0 : getSelectedWarehouseTotalRows().length === 0);
            
            sendDiscordBtn.textContent = 'Discord';
            transferSendBtn.textContent = 'Discord';
            warehouseDiscordBtn.textContent = 'Discord';
            
        }
    }

    function setMenuOpen(isOpen) {
        const wasOpen = sideMenu.classList.contains('open');
        sideMenu.classList.toggle('open', isOpen);
        sideMenu.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
        sideMenu.inert = !isOpen;
        menuToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        sideOverlay.hidden = !isOpen;
        sideOverlay.classList.toggle('open', isOpen);
        document.body.classList.toggle('menu-open', isOpen);

        if (isOpen) {
            menuClose.focus({ preventScroll: true });
        } else if (wasOpen && sideMenu.contains(document.activeElement)) {
            menuToggle.focus({ preventScroll: true });
        }
    }

    function hideLandingOverlay() {
        if (!landingOverlay || landingOverlay.hidden) {
            return;
        }

        landingOverlay.classList.remove('is-visible');
        landingOverlay.classList.add('is-hiding');
        window.setTimeout(() => {
            landingOverlay.hidden = true;
            landingOverlay.inert = true;
            landingOverlay.classList.remove('is-hiding');
            appShell.inert = false;
            mainTitle.focus({ preventScroll: true });
        }, 320);
    }

    function showLandingOverlay() {
        if (!landingOverlay) {
            return;
        }

        appShell.inert = true;
        landingOverlay.inert = false;
        landingOverlay.hidden = false;
        window.setTimeout(() => {
            landingOverlay.classList.add('is-visible');
            landingToolButtons[0]?.focus({ preventScroll: true });
        }, 120);
    }

    // Keep the original rows in memory for both inventory modes. Never put the
    // combined Qty cell into a store report, CSV download or Discord attachment.
    let inventoryCache = null;
    let inventoryRead = 0;
    let locations = [];
    const locationControl = id => document.getElementById(id);
    const locationBar = locationControl('locationBar');
    const compareDialog = locationControl('locationCompare');
    const batchDialog = locationControl('locationBatch');
    const storeCsv = locationControl('storeCsv');
    const negativeBatch = locationControl('negativeBatch');

    function setInventoryLocations(next) {
        locations = next;
        locationBar.hidden = !locations.length;
        if (!locations.length && storeInput.value && !getSelectedStoreName()) storeInput.value = '';
        renderStoreButtons();
    }

    function displayInventory() {
        let rows = inventoryCache.rows;
        const source = inventoryCache.multi;
        if (source) {
            const location = locations.find(entry => entry.label === storeInput.value);
            negativeBatch.hidden = currentMode !== 'negative';
            storeCsv.disabled = true;
            locationControl('locationStatus').textContent = location
                ? location.source + ' · ' + location.negativeCount + ' negative'
                : source.count.toLocaleString() + ' products · ' + locations.length + ' locations';
            if (!location) {
                lastReport = null;
                printBtn.disabled = sendDiscordBtn.disabled = true;
                tableContainer.innerHTML = '<p class="empty-state">Pick a store for its report or choose All Stores to compare quantities.</p>';
                updateHeader('', currentFile.name, 0, null, currentMode);
                return;
            }
            rows = source.forStore(location.id);
        }

        const report = currentMode === 'allByCategory'
            ? findAllRowsByCategory(rows)
            : findNegativeRowsFilteringColumns(rows, {
                includeSurplus: surplusToggle.checked,
                surplusThreshold: getSurplusThreshold()
            });
        lastReport = report;
        populateCategoryFilter(report);
        renderTable(tableContainer, report, copyNotice, selectedCategory, searchTerm);
        const count = getVisibleRowCount(report);
        updateHeader(storeInput.value, currentFile.name, count, report.totalRows, report.mode);
        printBtn.disabled = count === 0;
        sendDiscordBtn.disabled = !count || (source && !getSelectedStoreName());
        storeCsv.disabled = !count;
    }

    storeCsv.addEventListener('click', () => {
        if (!locations.length || !lastReport) return;
        const visible = getFilteredRows(lastReport, selectedCategory, searchTerm).rows;
        const csv = InventoryLocations.csv(lastReport, visible);
        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), getReportFileName(storeInput.value, 'csv'));
    });

    const compareSearch = locationControl('compareSearch');
    const compareNegative = locationControl('compareNegative');
    const compareRows = locationControl('compareRows');
    const pageSize = 75;
    let compareStart = 0;
    function comparePage(start = 0) {
        compareStart = start;
        const items = inventoryCache.multi.search(compareSearch.value, compareNegative.checked);
        const end = Math.min(items.length, start + pageSize);
        compareRows.replaceChildren();
        for (const item of items.slice(start, end)) {
            const tr = compareRows.insertRow();
            const product = tr.insertCell();
            product.textContent = item.name;
            const codes = document.createElement('small');
            codes.textContent = item.labels.join(' · ');
            product.appendChild(codes);
            for (const location of locations) {
                const cell = tr.insertCell();
                const qty = item.amounts.get(location.id);
                cell.textContent = qty ?? '—';
                if (Number(qty) < 0) cell.classList.add('negative');
            }
        }
        compareRows.closest('.location-grid').scrollTop = 0;
        locationControl('compareCount').textContent = items.length
            ? (start + 1) + '–' + end + ' of ' + items.length + ' products'
            : 'No matching products';
        locationControl('compareBack').disabled = !start;
        locationControl('compareNext').disabled = end >= items.length;
    }

    locationControl('compareStores').addEventListener('click', () => {
        const head = locationControl('compareHead');
        head.replaceChildren();
        for (const label of ['Product / barcode', ...locations.map(entry => entry.label)]) {
            const cell = document.createElement('th');
            cell.scope = 'col';
            cell.textContent = label;
            head.appendChild(cell);
        }
        compareSearch.value = searchTerm;
        compareNegative.checked = currentMode === 'negative';
        comparePage();
        compareDialog.showModal();
    });
    locationControl('compareBack').addEventListener('click', () => comparePage(compareStart - pageSize));
    locationControl('compareNext').addEventListener('click', () => comparePage(compareStart + pageSize));
    locationControl('compareClose').addEventListener('click', () => compareDialog.close());
    compareSearch.addEventListener('input', () => comparePage());
    compareNegative.addEventListener('change', () => comparePage());

    const batchConfirm = locationControl('batchConfirm');
    const batchClose = locationControl('batchClose');
    const batchStatus = locationControl('batchStatus');
    let batchRunning = false;
    let targets = [];

    function updateBatchCount() {
        const count = targets.filter(target => target.input.checked).length;
        batchConfirm.disabled = !count;
        batchStatus.textContent = count + ' selected';
    }

    negativeBatch.addEventListener('click', () => {
        if (batchRunning || !locations.length || currentMode !== 'negative') return;
        const list = locationControl('batchTargets');
        list.replaceChildren();
        batchClose.textContent = 'Cancel';
        batchConfirm.hidden = false;
        const plan = InventoryLocations.deliveryPlan(locations, storeNames, discordWebhooks);
        targets = plan.map(entry => {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.disabled = Boolean(entry.skip);
            input.checked = !entry.skip;
            input.addEventListener('change', updateBatchCount);
            const status = document.createElement('span');
            status.textContent = entry.skip || 'Ready';
            const name = entry.label === entry.source ? entry.label : entry.label + ' (' + entry.source + ')';
            label.append(input, name + ' · ' + entry.negativeCount, status);
            list.appendChild(label);
            return { ...entry, input, status };
        });
        updateBatchCount();
        batchDialog.showModal();
    });

    batchClose.addEventListener('click', () => batchDialog.close());
    batchDialog.addEventListener('cancel', event => {
        if (batchRunning) event.preventDefault();
    });
    batchDialog.addEventListener('close', () => { targets = []; });
    batchConfirm.addEventListener('click', async () => {
        if (batchRunning || !batchDialog.open || batchConfirm.hidden) return;
        const selected = targets.filter(target => !target.skip && target.input.checked);
        if (!selected.length) return;
        const source = inventoryCache.multi;
        batchRunning = true;
        batchConfirm.hidden = true;
        batchClose.disabled = true;
        targets.forEach(target => {
            target.input.disabled = true;
            if (!target.skip && !target.input.checked) target.status.textContent = 'Skipped';
        });
        let completed = 0;
        for (const target of selected) {
            target.status.textContent = 'Sending…';
            batchStatus.textContent = 'Sending ' + (++completed) + ' of ' + selected.length;
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 20000);
            try {
                const report = findNegativeRowsFilteringColumns(source.forStore(target.id, true));
                if (report.negativeRowCount !== target.negativeCount) throw new Error('Count mismatch');
                const pdf = buildDiscordPdfBlob(report, target.store, report.negativeRows);
                const content = '**' + getNegativeStockReportTitle() + '**\nStore: ' + target.store
                    + '\nNegative items: ' + report.negativeRowCount;
                const form = new FormData();
                form.append('payload_json', JSON.stringify({ content, allowed_mentions: { parse: [] } }));
                form.append('files[0]', pdf, getReportFileName(target.store, 'pdf', 'negative'));
                const result = await sendDiscordFormData(target.url, form, controller.signal);
                target.status.textContent = result.direct ? 'Unconfirmed · check Discord' : 'Sent';
            } catch {
                target.status.textContent = 'Failed · check Discord';
            } finally {
                window.clearTimeout(timer);
            }
        }
        batchStatus.textContent = 'Finished. Review each store before retrying.';
        batchClose.textContent = 'Close';
        batchClose.disabled = false;
        batchRunning = false;
    });

    function setMode(mode) {
        currentMode = mode;
        inventoryRead++;
        if (locations.length && getCsvToolKey() !== 'inventory') setInventoryLocations([]);
        appShell.dataset.workspace = mode;
        const descriptions = {
            negative: 'Find stock below zero and prepare a recount sheet.',
            allByCategory: 'Browse stock by category, product name, or SKU.',
            orderHelper: 'Prepare vendor orders using sales and stock on hand.',
            transferHelper: 'Match sending-store stock with receiving-store demand.',
            warehouseOrder: 'Prepare purchase orders and replenish stores from the warehouse.',
        };
        workspaceDescription.textContent = descriptions[mode];
        syncCurrentFileForMode(currentMode);
        const isNegativeMode = currentMode === 'negative';
        const isOrderMode = currentMode === 'orderHelper';
        const isTransferMode = currentMode === 'transferHelper';
        const isWarehouseMode = currentMode === 'warehouseOrder';
        
        const isFullInventoryMode = currentMode === 'allByCategory';

        document.getElementById('negativeNotesField').hidden = !isNegativeMode;
        document.getElementById('fullNotesField').hidden = !isFullInventoryMode;
        categoryFilterField.hidden = !isFullInventoryMode;
        searchField.hidden = !isFullInventoryMode;
        controlsPanel.hidden = (isTransferMode || isWarehouseMode);
        controlsPanel.classList.toggle('is-hidden', (isTransferMode || isWarehouseMode));
        categoryFilterField.classList.toggle('is-hidden', !isFullInventoryMode);
        searchField.classList.toggle('is-hidden', !isFullInventoryMode);
        reportControlTools.hidden = (isOrderMode || isTransferMode || isWarehouseMode);
        reportControlTools.classList.toggle('is-hidden', (isOrderMode || isTransferMode || isWarehouseMode));
        dropArea.hidden = (isTransferMode || isWarehouseMode);
        dropArea.classList.toggle('is-hidden', (isTransferMode || isWarehouseMode));
        reportButtons.hidden = (isTransferMode || isWarehouseMode);
        reportButtons.classList.toggle('is-hidden', (isTransferMode || isWarehouseMode));
        orderHelperPanel.hidden = !isOrderMode;
        orderHelperPanel.classList.toggle('is-hidden', !isOrderMode);
        transferHelperPanel.hidden = !isTransferMode;
        transferHelperPanel.classList.toggle('is-hidden', !isTransferMode);
        warehouseOrderPanel.hidden = !isWarehouseMode;
        warehouseOrderPanel.classList.toggle('is-hidden', !isWarehouseMode);
        
        
        tableContainer.classList.toggle('warehouse-scroll-wrapper', isWarehouseMode);
        surplusControlsWrap.hidden = !isNegativeMode;
        surplusControlsWrap.classList.toggle('is-hidden', !isNegativeMode);
        negativeGuideWrap.hidden = !isNegativeMode;
        negativeGuideWrap.classList.toggle('is-hidden', !isNegativeMode);
        if (!isOrderMode) {
            setOrderGuideOpen(false);
        }
        if (!isNegativeMode) {
            setNegativeGuideOpen(false);
        }

        if (!isFullInventoryMode) {
            selectedCategory = '__all__';
            categoryFilter.value = '__all__';
            categoryFilter.disabled = true;
            searchTerm = '';
            searchInput.value = '';
            searchInput.disabled = true;
        } else {
            searchInput.disabled = !currentFile;
        }

        modeButtons.forEach(button => {
            const isActive = button.dataset.mode === currentMode;
            button.classList.toggle('active', isActive);
            button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });

        uploaderText.textContent = currentFile ? `Loaded: ${currentFile.name}` : getUploaderPrompt(currentMode);
        clearBtn.disabled = !currentFile;

        if (isOrderMode && (orderRawRows.length || customOrderRows.length || orderCalculatedRows.length)) {
            renderOrderHelper();
        } else if (isTransferMode && transferRows.length) {
            renderTransferHelper();
        } else if (isWarehouseMode) {
            renderWarehouseOrder();
        } else if (currentFile && !currentFile.restoredOrderProgress) {
            processCurrentFile();
        } else {
            lastReport = null;
            tableContainer.innerHTML = '';
            updateHeader(storeInput.value, null, 0, null, currentMode);
        }
    }

    renderStoreControls();
    syncSurplusControls();
    setMode(currentMode);
    showLandingOverlay();
    updateOrderProgressControls();
    updateWarehouseProgressControls();

    function setStoreName(storeName) {
        if (locations.length && !locations.some(entry => entry.label === storeName)) storeName = '';
        storeInput.value = storeName;
        storeButtons.forEach(button => {
            button.classList.toggle('active', button.dataset.store === storeName);
        });
        syncDiscordStoreSelect(storeName);
        if (locations.length) {
            displayInventory();
            return;
        }

        if (currentMode === 'orderHelper' && storeName && !activeOrderProgressId) {
            const currentLabel = orderSaveLabelInput.value.trim();
            const orderFile = csvFilesByTool.orderHelper;
            const fileLabel = orderFile && orderFile.name
                ? orderFile.name.replace(/\.csv$/i, '').replace(/\s+/g, ' ').trim()
                : '';
            if (!currentLabel || currentLabel === fileLabel || currentLabel === 'Order Helper') {
                orderSaveLabelInput.value = storeName;
            }
        }

        if (lastReport) {
            updateHeader(storeInput.value, currentFile ? currentFile.name : null, getVisibleRowCount(lastReport), lastReport.totalRows, lastReport.mode);
        } else {
            updateHeader(storeInput.value, currentFile ? currentFile.name : null, 0, currentFile ? 0 : null, currentMode);
        }
    }

    function getVisibleRowCount(report) {
        if (!report) {
            return 0;
        }

        if (report.mode === 'orderHelper') {
            return getVisibleOrderRows().length;
        }
        if (report.mode === 'transferHelper') {
            return getSelectedTransferRows().length;
        }
        if (report.mode === 'warehouseOrder') {
            return getSelectedWarehouseRows().length;
        }
        {}

        return getFilteredRows(report, selectedCategory, searchTerm).rows.length;
    }

    function populateCategoryFilter(report) {
        categoryFilter.innerHTML = '<option value="__all__">All categories</option>';

        if (!report || currentMode === 'negative' || report.categoryIndex === -1) {
            selectedCategory = '__all__';
            categoryFilter.disabled = true;
            return;
        }

        const categories = Array.from(new Set(report.negativeRows.map(cols => {
            return (cols[report.categoryIndex] || '').trim() || 'Uncategorized';
        }))).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

        categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            categoryFilter.appendChild(option);
        });

        if (!categories.includes(selectedCategory)) {
            selectedCategory = '__all__';
        }

        categoryFilter.value = selectedCategory;
        categoryFilter.disabled = categories.length === 0;
    }

    function setLoadedFile(file) {
        const looksLikeCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
        if (!looksLikeCsv) {
            tableContainer.innerHTML = '<p class="empty-state error">Please choose a CSV file.</p>';
            return;
        }

        const toolKey = getCsvToolKey();
        if (!toolKey) {
            showNotice('Use this page\'s upload boxes for CSV files.');
            return;
        }

        if (toolKey === 'inventory') {
            inventoryCache = null;
            if (locations.length) {
                storeInput.value = '';
                setInventoryLocations([]);
            }
        }
        csvFilesByTool[toolKey] = file;
        currentFile = file;
        lastReport = null;

        if (toolKey === 'orderHelper') {
            orderRawRows = [];
            orderCalculatedRows = [];
            customOrderRows = [];
            orderQtyOverrides = new Map();
            orderVendorOverrides = new Map();
            orderInvoiceOverrides = new Map();
            activeOrderProgressId = '';
            orderSaveLabelInput.value = getDefaultOrderSaveLabel();
        } else if (toolKey === 'inventory') {
            selectedCategory = '__all__';
            searchTerm = '';
            searchInput.value = '';
            categoryFilter.innerHTML = '<option value="__all__">All categories</option>';
            categoryFilter.disabled = true;
        }

        uploaderText.textContent = `Loaded: ${currentFile.name}`;
        printBtn.disabled = true;
        sendDiscordBtn.disabled = true;
        clearBtn.disabled = false;
        searchInput.disabled = currentMode !== 'allByCategory';
        tableContainer.innerHTML = '';
        copyNotice.textContent = '';
        updateHeader(storeInput.value, currentFile.name, 0, null, currentMode);
        processCurrentFile();
    }

    function resetReport() {
        const activeMode = currentMode;
        const toolKey = getCsvToolKey(activeMode);

        if (toolKey) {
            csvFilesByTool[toolKey] = null;
            if (toolKey === 'inventory') {
                inventoryCache = null;
                if (locations.length) {
                    storeInput.value = '';
                    setInventoryLocations([]);
                }
            }
        }
        currentFile = null;
        lastReport = null;

        if (activeMode === 'orderHelper') {
            orderRawRows = [];
            orderCalculatedRows = [];
            customOrderRows = [];
            orderQtyOverrides = new Map();
            orderVendorOverrides = new Map();
            orderInvoiceOverrides = new Map();
            activeOrderProgressId = '';
            orderSaveLabelInput.value = '';
            orderVendorFilter.innerHTML = '<option value="">All categories / vendors</option>';
            orderSourceInput.value = '';
            orderInvoiceInput.value = '';
            orderSearchInput.value = '';
            orderProductSort.value = 'productAsc';
            orderShowSales60.checked = false;
            orderShowSales90.checked = false;
            orderOnlySold30.checked = false;
            clearNewProductForm();
            setNewProductPanelOpen(false);
            updateOrderProgressControls();
        } else if (activeMode === 'warehouseOrder') {
            warehouseFullInventoryRows = [];
            warehouseLowStockRows = [];
            warehouseRows = [];
            warehouseQtyOverrides = new Map();
            warehouseTotalQtyOverrides = new Map();
            warehouseSelectedStores = new Set();
            warehouseFullInventoryFileName = '';
            warehouseLowStockFileName = '';
            activeWarehouseProgressId = '';
            warehouseSaveLabelInput.value = '';
            warehouseSearchInput.value = '';
            warehouseVendorInput.value = '';
            warehouseInvoiceInput.value = '';
            warehouseCategoryFilter.innerHTML = '<option value="">All categories</option>';
            warehouseCategoryFilter.disabled = true;
            warehouseShowSales7.checked = true;
            warehouseShowSales30.checked = true;
            warehouseFullInvFile.value = '';
            warehouseLowStockFile.value = '';
            warehouseFullInvStatus.textContent = 'Choose the full inventory report with all store quantities.';
            warehouseLowStockStatus.textContent = 'Choose the low stock report with 7 / 30 day sales for all stores.';
            warehouseStoreToggles.innerHTML = '';
        }

        searchInput.value = '';
        searchInput.disabled = true;
        searchTerm = '';
        fileInput.value = '';
        selectedCategory = '__all__';
        categoryFilter.innerHTML = '<option value="__all__">All categories</option>';
        categoryFilter.disabled = true;
        if (activeMode === 'negative') {
            surplusToggle.checked = false;
            surplusThreshold.value = '50';
            syncSurplusControls();
        }
        uploaderText.textContent = getUploaderPrompt(activeMode);
        tableContainer.innerHTML = '';
        lastReport = null;
        copyNotice.textContent = '';
        printBtn.disabled = true;
        sendDiscordBtn.disabled = true;
        clearBtn.disabled = true;
        if (activeMode === 'warehouseOrder') {
            warehousePrintBtn.disabled = true;
            warehouseDiscordBtn.disabled = true;
        }
        setMode(activeMode);
    }

    function processOrderFile() {
        if (!currentFile) {
            alert('Please drop a CSV file or click to select one.');
            return;
        }

        if (currentFile.restoredOrderProgress) {
            renderOrderHelper();
            return;
        }

        tableContainer.innerHTML = '<p class="empty-state">Reading order CSV...</p>';

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                orderRawRows = parseOrderRows(ev.target.result);
                if (!orderRawRows.length) {
                    throw new Error('No order rows found.');
                }

                populateOrderVendorFilter();
                populateNewProductCategorySelect(orderVendorFilter.value);
                renderOrderHelper();
            } catch (err) {
                console.error(err);
        orderRawRows = [];
        orderCalculatedRows = [];
        customOrderRows = [];
        orderQtyOverrides = new Map();
        orderVendorOverrides = new Map();
        orderInvoiceOverrides = new Map();
                lastReport = null;
                tableContainer.innerHTML = '<p class="empty-state error">There was a problem reading this order CSV. Expected columns include Product name, Category, Qty, Last Sales/7 Days, and Last Sales/30 Days.</p>';
                orderStatusText.textContent = 'Order CSV could not be read.';
                printBtn.disabled = true;
                sendDiscordBtn.disabled = true;
                downloadOrderCsvBtn.disabled = true;
                downloadOrderReviewCsvBtn.disabled = true;
            }
        };

        reader.onerror = () => {
            tableContainer.innerHTML = '<p class="empty-state error">The order CSV file could not be opened.</p>';
            printBtn.disabled = true;
            sendDiscordBtn.disabled = true;
        };

        reader.readAsText(currentFile);
    }

    function readTransferCsvFile(file, fileType) {
        if (!file || !/\.csv$/i.test(file.name)) {
            showNotice('Choose a CSV file first.');
            return;
        }

        const isFullInventory = fileType === 'fullInventory';
        const statusEl = isFullInventory ? transferFullInvStatus : transferLowStockStatus;
        statusEl.textContent = `Reading: ${file.name}`;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                if (isFullInventory) {
                    transferFullInventoryRows = parseTransferFullInventoryRows(ev.target.result);
                    transferFullInventoryFileName = file.name;
                    if (!transferFullInventoryRows.length) {
                        throw new Error('No full inventory rows found.');
                    }
                    statusEl.textContent = `Loaded full inventory: ${file.name}`;
                } else {
                    transferLowStockRows = parseTransferLowStockRows(ev.target.result);
                    transferLowStockFileName = file.name;
                    if (!transferLowStockRows.length) {
                        throw new Error('No low stock rows found.');
                    }
                    statusEl.textContent = `Loaded low stock: ${file.name}`;
                }

                transferQtyOverrides = new Map();
                clearBtn.disabled = false;
                updateHeader(storeInput.value, `${transferFullInventoryFileName || 'Full inventory'} + ${transferLowStockFileName || 'Low stock'}`, 0, null, 'transferHelper');
                renderTransferHelper();
            } catch (err) {
                console.error(err);
                if (isFullInventory) {
                    transferFullInventoryRows = [];
                    transferFullInventoryFileName = '';
                    statusEl.textContent = 'Full inventory CSV could not be read.';
                } else {
                    transferLowStockRows = [];
                    transferLowStockFileName = '';
                    statusEl.textContent = 'Low stock CSV could not be read.';
                }
                transferQtyOverrides = new Map();
                renderTransferHelper();
            }
        };

        reader.onerror = () => {
            statusEl.textContent = `${isFullInventory ? 'Full inventory' : 'Low stock'} CSV could not be opened.`;
        };

        reader.readAsText(file);
    }

    function processTransferFile() {
        renderTransferHelper();
    }

    function readWarehouseCsvFile(file, fileType) {
        if (!file || !/\.csv$/i.test(file.name)) {
            showNotice('Choose a CSV file first.');
            return;
        }

        const isFullInventory = fileType === 'fullInventory';
        const statusEl = isFullInventory ? warehouseFullInvStatus : warehouseLowStockStatus;
        statusEl.textContent = `Reading: ${file.name}`;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                if (isFullInventory) {
                    warehouseFullInventoryRows = parseWarehouseFullInventoryRows(ev.target.result);
                    warehouseFullInventoryFileName = file.name;
                    if (!warehouseFullInventoryRows.length) {
                        throw new Error('No full inventory rows found.');
                    }
                    statusEl.textContent = `Loaded full inventory: ${file.name}`;
                } else {
                    warehouseLowStockRows = parseWarehouseLowStockRows(ev.target.result);
                    warehouseLowStockFileName = file.name;
                    if (!warehouseLowStockRows.length) {
                        throw new Error('No low stock rows found.');
                    }
                    statusEl.textContent = `Loaded low stock: ${file.name}`;
                }

                warehouseQtyOverrides = new Map();
                warehouseTotalQtyOverrides = new Map();
                activeWarehouseProgressId = '';
                warehouseSaveLabelInput.value = getDefaultWarehouseSaveLabel();
                clearBtn.disabled = false;
                updateHeader(storeInput.value, `${warehouseFullInventoryFileName || 'Full inventory'} + ${warehouseLowStockFileName || 'Low stock'}`, 0, null, 'warehouseOrder');
                renderWarehouseOrder();
                saveWarehouseProgress();
            } catch (err) {
                console.error(err);
                if (isFullInventory) {
                    warehouseFullInventoryRows = [];
                    warehouseFullInventoryFileName = '';
                    statusEl.textContent = 'Full inventory CSV could not be read.';
                } else {
                    warehouseLowStockRows = [];
                    warehouseLowStockFileName = '';
                    statusEl.textContent = 'Low stock CSV could not be read. Make sure it includes Last Sales/7 Days and Last Sales/30 Days.';
                }
                warehouseQtyOverrides = new Map();
                warehouseTotalQtyOverrides = new Map();
                renderWarehouseOrder();
            }
        };

        reader.onerror = () => {
            statusEl.textContent = `${isFullInventory ? 'Full inventory' : 'Low stock'} CSV could not be opened.`;
        };

        reader.readAsText(file);
    }

    function processWarehouseOrderFile() {
        renderWarehouseOrder();
    }

    function processCurrentFile() {
        if (currentMode === 'orderHelper') {
            processOrderFile();
            return;
        }
        if (currentMode === 'transferHelper') {
            processTransferFile();
            return;
        }
        if (currentMode === 'warehouseOrder') {
            processWarehouseOrderFile();
            return;
        }

        if (currentFile && currentFile.restoredOrderProgress) {
            tableContainer.innerHTML = '<p class="empty-state">Resume saved orders from Order Helper.</p>';
            updateHeader(storeInput.value, null, 0, null, currentMode);
            return;
        }

        if (!currentFile) {
            alert('Please drop a CSV file or click to select one.');
            return;
        }

        const file = currentFile;
        const read = ++inventoryRead;
        const isCurrent = () => file === currentFile && read === inventoryRead && getCsvToolKey() === 'inventory';

        function failed(message) {
            lastReport = null;
            inventoryCache = null;
            setInventoryLocations([]);
            tableContainer.textContent = message;
            printBtn.disabled = sendDiscordBtn.disabled = true;
            updateHeader('', file.name, 0, null, currentMode);
        }

        function showFile() {
            try {
                if (inventoryCache.multi) {
                    setInventoryLocations(inventoryCache.multi.locations(storeNames));
                    const selected = locations.find(entry => entry.label === storeInput.value);
                    if (!selected) {
                        setStoreName(locations.length === 1 ? locations[0].label : '');
                        return;
                    }
                }
                displayInventory();
            } catch (error) {
                failed(error.message);
            }
        }

        if (inventoryCache?.file === file) {
            showFile();
            return;
        }
        tableContainer.innerHTML = '<p class="empty-state">Reading CSV...</p>';
        const reader = new FileReader();
        reader.onload = event => {
            if (!isCurrent()) return;
            try {
                const rows = parseCSV(event.target.result);
                if (!rows.length) return failed('This CSV appears to be empty.');
                const multi = InventoryLocations.parse(rows, getReportStructure(rows[0]));
                inventoryCache = { file, rows, multi };
                showFile();
            } catch (error) {
                failed(error.message);
            }
        };
        reader.onerror = () => {
            if (isCurrent()) failed('The CSV file could not be opened.');
        };
        reader.readAsText(file);
    }

    dropArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.add('dragover');
    });

    dropArea.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.remove('dragover');
    });

    dropArea.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files && files[0]) {
            fileInput.value = '';
            setLoadedFile(files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files && files[0]) {
            setLoadedFile(files[0]);
        }
    });

    clearBtn.addEventListener('click', resetReport);
    sendDiscordBtn.addEventListener('click', sendCurrentReportToDiscord);
    saveDiscordBtn.addEventListener('click', saveDiscordWebhooks);
    testDiscordBtn.addEventListener('click', testSelectedDiscordWebhook);
    notifyPickupBtn.addEventListener('click', notifyPickupReady);
    checkServerBtn.addEventListener('click', () => checkLocalHelperStatus());
    restartServerBtn.addEventListener('click', restartLocalHelper);
    exportSettingsBtn.addEventListener('click', exportSettingsBackup);
    importSettingsBtn.addEventListener('click', () => importSettingsInput.click());
    importSettingsInput.addEventListener('change', importSettingsBackup);
    discordStoreSelect.addEventListener('change', hydrateSelectedDiscordWebhook);
    themeToggle.addEventListener('change', () => {
        applyTheme(themeToggle.checked ? 'dark' : 'light');
    });
    addStoreBtn.addEventListener('click', addStore);
    storeManagerInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            addStore();
        }
    });
    addOrderVendorBtn.addEventListener('click', addOrderVendor);
    newOrderVendorInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            addOrderVendor();
        }
    });
    surplusToggle.addEventListener('change', () => {
        syncSurplusControls();
        if (currentMode === 'negative' && currentFile) {
            processCurrentFile();
        }
    });
    surplusThreshold.addEventListener('input', () => {
        if (currentMode === 'negative' && currentFile && surplusToggle.checked) {
            processCurrentFile();
        }
    });
    orderInputs.forEach(input => {
        input.addEventListener('input', () => {
            if (currentMode === 'orderHelper') {
                if (orderCalculationInputs.has(input)) {
                    orderQtyOverrides = new Map();
                }
                if (input === orderInvoiceInput) {
                    applyTopInvoiceToSelectedOrderVendor();
                }
                renderOrderHelper();
            }
        });
        input.addEventListener('change', () => {
            if (currentMode === 'orderHelper') {
                if (orderCalculationInputs.has(input)) {
                    orderQtyOverrides = new Map();
                }
                if (input === orderInvoiceInput) {
                    applyTopInvoiceToSelectedOrderVendor();
                }
                renderOrderHelper();
            }
        });
    });
    transferFromStore.addEventListener('change', () => {
        transferQtyOverrides = new Map();
        renderTransferHelper();
    });
    transferToStore.addEventListener('change', renderTransferHelper);
    transferSearchInput.addEventListener('input', renderTransferHelper);
    transferCategoryFilter.addEventListener('change', renderTransferHelper);
    transferFullInvFile.addEventListener('change', (event) => {
        const file = event.target.files && event.target.files[0];
        if (file) {
            readTransferCsvFile(file, 'fullInventory');
        }
    });
    transferLowStockFile.addEventListener('change', (event) => {
        const file = event.target.files && event.target.files[0];
        if (file) {
            readTransferCsvFile(file, 'lowStock');
        }
    });
    exportTransferCsvBtn.addEventListener('click', exportTransferRows);
    warehouseSearchInput.addEventListener('input', renderWarehouseOrder);
    warehouseCategoryFilter.addEventListener('change', () => {
        renderWarehouseOrder();
        saveWarehouseProgress();
    });
    warehouseShowSales7.addEventListener('change', () => {
        renderWarehouseOrder();
        saveWarehouseProgress();
    });
    warehouseShowSales30.addEventListener('change', () => {
        renderWarehouseOrder();
        saveWarehouseProgress();
    });
    warehouseTransferOnly.addEventListener('change', () => {
        renderWarehouseOrder();
        saveWarehouseProgress();
    });
    warehouseFullInvFile.addEventListener('change', (event) => {
        const file = event.target.files && event.target.files[0];
        if (file) {
            readWarehouseCsvFile(file, 'fullInventory');
        }
    });
    warehouseLowStockFile.addEventListener('change', (event) => {
        const file = event.target.files && event.target.files[0];
        if (file) {
            readWarehouseCsvFile(file, 'lowStock');
        }
    });
    downloadOrderCsvBtn.addEventListener('click', () => {
        exportSuggestedOrderRows(sortOrderRows(orderCalculatedRows.filter(row => row.suggested > 0)), 'suggested-order-only.csv');
    });
    downloadOrderReviewCsvBtn.addEventListener('click', () => {
        exportOrderRows(getVisibleOrderRows(), 'inventory-order-review.csv');
    });
    saveOrderProgressBtn.addEventListener('click', () => {
        saveOrderProgress({ showMessage: true });
    });
    restoreOrderProgressBtn.addEventListener('click', restoreOrderProgress);
    clearOrderProgressBtn.addEventListener('click', () => {
        clearSavedOrderProgress(true);
    });
    savedOrderSelect.addEventListener('change', updateOrderProgressControls);
    orderSaveLabelInput.addEventListener('change', () => {
        if (currentMode === 'orderHelper' && (orderRawRows.length || customOrderRows.length)) {
            saveOrderProgress();
        } else {
            updateOrderProgressControls();
        }
    });
    saveWarehouseProgressBtn.addEventListener('click', () => {
        saveWarehouseProgress({ showMessage: true });
    });
    restoreWarehouseProgressBtn.addEventListener('click', restoreWarehouseProgress);
    clearWarehouseProgressBtn.addEventListener('click', () => {
        clearSavedWarehouseProgress(true);
    });
    savedWarehouseSelect.addEventListener('change', updateWarehouseProgressControls);
    warehouseSaveLabelInput.addEventListener('change', () => {
        if (currentMode === 'warehouseOrder' && (warehouseFullInventoryRows.length || warehouseLowStockRows.length)) {
            saveWarehouseProgress();
        } else {
            updateWarehouseProgressControls();
        }
    });
    [warehouseVendorInput, warehouseInvoiceInput, warehouseSearchInput].forEach(input => {
        input.addEventListener('change', () => {
            if (currentMode === 'warehouseOrder') {
                saveWarehouseProgress();
            }
        });
    });
    addNewProductBtn.addEventListener('click', () => {
        setNewProductPanelOpen(newProductPanel.hidden);
    });
    saveNewProductBtn.addEventListener('click', addNewProductToOrder);
    cancelNewProductBtn.addEventListener('click', () => {
        clearNewProductForm();
        setNewProductPanelOpen(false);
    });
    [newProductNameInput, newProductCategorySelect, newProductPriceInput, newProductCostInput, newProductQtyInput].forEach(input => {
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                addNewProductToOrder();
            }
        });
    });
    
    
    
    
    
    orderGuideToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        setOrderGuideOpen(orderGuideTooltip.hidden);
    });
    orderGuideTooltip.addEventListener('click', (event) => {
        event.stopPropagation();
    });
    negativeGuideToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        setNegativeGuideOpen(negativeGuideTooltip.hidden);
    });
    negativeGuideTooltip.addEventListener('click', (event) => {
        event.stopPropagation();
    });

    storeInput.addEventListener('input', () => {
        const selectedStore = getSelectedStoreName();
        storeButtons.forEach(button => {
            button.classList.toggle('active', button.dataset.store === selectedStore);
        });
        syncDiscordStoreSelect(selectedStore);
        if (lastReport) {
            updateHeader(storeInput.value, currentFile ? currentFile.name : null, getVisibleRowCount(lastReport), lastReport.totalRows, lastReport.mode);
        }
    });

    modeButtons.forEach(button => {
        button.addEventListener('click', () => {
            setMode(button.dataset.mode);
            setMenuOpen(false);
            mainTitle.focus();
            window.scrollTo(0, 0);
        });
    });

    landingToolButtons.forEach(button => {
        button.addEventListener('click', () => {
            setMode(button.dataset.mode);
            setMenuOpen(false);
            hideLandingOverlay();
        });
    });

    menuToggle.addEventListener('click', () => {
        setMenuOpen(true);
    });

    workspaceHome.addEventListener('click', showLandingOverlay);

    menuClose.addEventListener('click', () => {
        setMenuOpen(false);
    });

    sideOverlay.addEventListener('click', () => {
        setMenuOpen(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            setMenuOpen(false);
            setOrderGuideOpen(false);
            setNegativeGuideOpen(false);
        }
    });

    document.addEventListener('click', () => {
        setOrderGuideOpen(false);
        setNegativeGuideOpen(false);
    });

    categoryFilter.addEventListener('change', () => {
        selectedCategory = categoryFilter.value;
        if (currentFile) {
            processCurrentFile();
        }
    });

    searchInput.addEventListener('input', () => {
        if (currentMode === 'negative') {
            searchTerm = '';
            searchInput.value = '';
            return;
        }

        searchTerm = searchInput.value.trim();
        if (currentFile) {
            processCurrentFile();
        }
    });

    function updateInventoryPrintLayout() {
        document.body.classList.toggle('inventory-barcode-print', currentMode === 'negative' || currentMode === 'allByCategory');
    }
    window.addEventListener('beforeprint', updateInventoryPrintLayout);
    window.addEventListener('afterprint', () => document.body.classList.remove('inventory-barcode-print'));

    function printCurrentView() {
        const storeName = currentMode === 'transferHelper'
            ? `${transferFromStore.value} to ${transferToStore.value}`.trim()
            : currentMode === 'warehouseOrder'
                ? 'Warehouse'
            : (storeInput.value || '').trim();
        const dateStr = new Date().toLocaleDateString().replace(/[\/\\:*?"<>|]/g, '-');
        const printTitle = getPrintReportTitle(currentMode);
        const baseTitle = storeName ? `${printTitle} ${storeName} ${dateStr}` : `${printTitle} ${dateStr}`;
        document.title = baseTitle;
        window.print();
    }

    printBtn.addEventListener('click', printCurrentView);
    transferPrintBtn.addEventListener('click', printCurrentView);
    transferSendBtn.addEventListener('click', sendCurrentReportToDiscord);
    transferClearBtn.addEventListener('click', resetReport);
    warehousePrintBtn.addEventListener('click', printCurrentView);
    warehouseDiscordBtn.addEventListener('click', sendCurrentReportToDiscord);
    warehouseClearBtn.addEventListener('click', resetReport);

    sendServerHeartbeat();
    window.addEventListener('focus', sendServerHeartbeat);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            sendServerHeartbeat();
        }
    });
    setInterval(sendServerHeartbeat, 5000);

    if ('serviceWorker' in navigator && window.isSecureContext) {
        navigator.serviceWorker.register('service-worker.js').catch(error => {
            console.warn('Syncventory service worker registration failed.', error);
        });
    }
});
