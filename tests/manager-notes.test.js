const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = { document: { addEventListener() {} } };
vm.runInNewContext(fs.readFileSync(require.resolve('../script.js'), 'utf8'), app);

function mount(localStorage) {
    const browser = Object.assign(new EventTarget(), { localStorage });
    const input = Object.assign(new EventTarget(), { value: '', focus() {} });
    const button = new EventTarget();
    const status = { textContent: 'Saved' };
    app.setupNegativeNotes(input, button, status, browser);
    function type(value) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
    }
    return { input, button, status, type };
}

test('negative notes survive reload until cleared by button or keyboard', () => {
    const data = new Map();
    const storage = {
        getItem: key => data.get(key),
        setItem: (key, value) => data.set(key, value),
        removeItem: key => data.delete(key)
    };
    const first = mount(storage);
    first.type('Count again\nCheck back room');
    const next = mount(storage);
    assert.equal(next.input.value, first.input.value);
    assert.equal(next.button.disabled, false);
    next.button.dispatchEvent(new Event('click'));
    assert.equal(next.input.value, '');
    assert.equal(next.button.disabled, true);
    assert.equal(mount(storage).input.value, '');
    next.type('New note');
    next.type('');
    assert.equal(data.size, 0);
});

test('storage restrictions leave notes usable for this session', () => {
    const { type, input, status, button } = mount(null);
    type('Recount');
    assert.equal(input.value, 'Recount');
    assert.match(status.textContent, /unavailable/i);
    button.dispatchEvent(new Event('click'));
    assert.equal(input.value, '');
});
