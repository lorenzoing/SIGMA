import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreferences, DEFAULT_PREFERENCES } from '../js/core/preferences.js';

const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';

function fakeIndexedDB(t) {
    const databases = new Map();
    Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: { open(name) {
            const request = {};
            queueMicrotask(() => {
                if (!databases.has(name)) databases.set(name, new Map());
                const records = databases.get(name);
                request.result = {
                    transaction: () => {
                        const tx = { objectStore: () => ({
                            get(key) {
                                const read = {};
                                queueMicrotask(() => {
                                    read.result = structuredClone(records.get(key));
                                    read.onsuccess();
                                    tx.oncomplete();
                                });
                                return read;
                            },
                            put: (value, key) => records.set(key, structuredClone(value)),
                        }) };
                        return tx;
                    },
                };
                request.onsuccess();
            });
            return request;
        } },
    });
    t.after(() => { delete globalThis.indexedDB; });
}

function remote(rows = new Map()) {
    const writes = [];
    const api = {
        failed: false,
        from(table) {
            assert.equal(table, 'user_preferences');
            const query = {
                select: () => query, abortSignal: () => query,
                eq: (column, userId) => {
                    assert.equal(column, 'user_id');
                    return { abortSignal: () => ({ maybeSingle: async () => ({ data: rows.get(userId) ?? null }) }) };
                },
            };
            return query;
        },
        rpc(action, request) {
            assert.equal(action, 'sigma_save_preferences');
            writes.push(request);
            return { abortSignal: () => ({ single: async () => {
                if (api.failed) return { error: { message: 'fallo simulado' } };
                const id = request.p_user_id;
                const row = rows.get(id) ?? { user_id: id, ...DEFAULT_PREFERENCES };
                if ('p_color_mode' in request) row.color_mode = request.p_color_mode;
                if ('p_route_theme' in request) row.route_theme = request.p_route_theme;
                rows.set(id, row);
                return { data: row };
            } }) };
        },
    };
    return { api, writes, rows };
}

test('Los valores iniciales no escriben y una cuenta sin caché recupera sus valores remotos', async t => {
    fakeIndexedDB(t);
    const service = remote(new Map([[first, { user_id: first, color_mode: 'dark', route_theme: 'orbit' }]]));
    const preferences = createPreferences();
    const states = [];
    const unsubscribe = preferences.subscribe(state => states.push(state));
    await preferences.activate(service.api, first);
    assert.deepEqual(states.find(state => state.status === 'loading').values, DEFAULT_PREFERENCES);
    assert.deepEqual(preferences.getSnapshot().values, { color_mode: 'dark', route_theme: 'orbit' });
    assert.equal(service.writes.length, 0);
    await preferences.activate(service.api, second);
    assert.deepEqual(preferences.getSnapshot().values, DEFAULT_PREFERENCES);
    unsubscribe();
    const observed = states.length;
    preferences.clear();
    assert.equal(states.length, observed);
    assert.deepEqual(preferences.getSnapshot(), { userId: null, values: null, status: 'inactive' });
});

test('IndexedDB conserva el cambio por UUID y el reintento envía solo el campo editado', async t => {
    fakeIndexedDB(t);
    let online = false;
    const service = remote(new Map([[first, { user_id: first, color_mode: 'dark', route_theme: 'orbit' }]]));
    const preferences = createPreferences({ isOnline: () => online });
    await preferences.activate(service.api, first);
    await preferences.update({ route_theme: 'future-theme' });
    await preferences.sync();
    preferences.clear();
    const reopened = createPreferences({ isOnline: () => online });
    await reopened.activate(service.api, second);
    assert.deepEqual(reopened.getSnapshot().values, DEFAULT_PREFERENCES);
    await reopened.activate(service.api, first);
    assert.equal(reopened.getSnapshot().values.route_theme, 'future-theme');
    assert.equal(reopened.getSnapshot().status, 'pending');
    online = true;
    service.api.failed = true;
    await reopened.sync();
    assert.equal(reopened.getSnapshot().status, 'error');
    service.api.failed = false;
    await reopened.sync();
    assert.deepEqual(service.writes.at(-1), { p_user_id: first, p_route_theme: 'future-theme' });
    assert.deepEqual(reopened.getSnapshot().values, { color_mode: 'dark', route_theme: 'future-theme' });
    const count = service.writes.length;
    await reopened.sync();
    assert.equal(service.writes.length, count);
});

test('Una lectura que termina tras cambiar de cuenta no publica los datos anteriores', async t => {
    fakeIndexedDB(t);
    const preferences = createPreferences();
    const service = remote();
    let arrived, respond;
    const requested = new Promise(resolve => { arrived = resolve; });
    const response = new Promise(resolve => { respond = resolve; });
    const late = { from: () => ({ select: () => ({ eq: () => ({ abortSignal: signal => {
        arrived(signal);
        return { maybeSingle: () => response };
    } }) }) }) };
    const oldAccount = preferences.activate(late, first);
    const signal = await requested;
    await preferences.activate(service.api, second);
    assert.equal(signal.aborted, true);
    respond({ data: { user_id: first, color_mode: 'dark', route_theme: 'orbit' } });
    await oldAccount;
    assert.deepEqual(preferences.getSnapshot(), { userId: second, values: DEFAULT_PREFERENCES, status: 'synced' });
});
