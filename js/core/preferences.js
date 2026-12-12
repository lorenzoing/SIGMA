export const DEFAULT_PREFERENCES = Object.freeze({ color_mode: 'light', route_theme: 'sigma' });

const fields = Object.keys(DEFAULT_PREFERENCES);
const modes = new Set(['light', 'dark', 'system']);
const themePattern = /^[a-z][a-z0-9_-]{0,63}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const emptyRecord = () => ({ remote: null, pending: {} });

function indexedPreferences() {
    let connection;
    function open() {
        connection ??= new Promise((resolve, reject) => {
            const request = globalThis.indexedDB.open('sigma-user-preferences', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('preferences');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => { db.close(); connection = undefined; };
                resolve(db);
            };
        }).catch(error => { connection = undefined; throw error; });
        return connection;
    }
    async function access(userId, change) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('preferences', change ? 'readwrite' : 'readonly');
            const store = tx.objectStore('preferences');
            const request = store.get(userId);
            let record;
            tx.oncomplete = () => resolve(record);
            tx.onabort = () => reject(tx.error ?? new Error('No se guardaron las preferencias locales.'));
            request.onsuccess = () => {
                record = request.result ?? emptyRecord();
                if (change) {
                    record = change(record);
                    store.put(record, userId);
                }
            };
        });
    }
    return { read: userId => access(userId), change: access };
}

function valuesFrom(row) {
    return Object.fromEntries(fields.map(field => [field, row[field]]));
}

function pendingValues(record) {
    return Object.fromEntries(Object.entries(record.pending).map(([field, entry]) => [field, entry.value]));
}

function validatePatch(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Preferencias inválidas.');
    for (const [field, value] of Object.entries(patch)) {
        const valid = field === 'color_mode' ? modes.has(value)
            : field === 'route_theme' && typeof value === 'string' && themePattern.test(value);
        if (!valid) throw new TypeError('Campo o valor de preferencia inválido: ' + field);
    }
}

/** Store for the active, already verified account. Pending edits are per field. */
export function createPreferences({ storage = indexedPreferences(), isOnline = () => globalThis.navigator?.onLine !== false } = {}) {
    let active;
    let snapshot = Object.freeze({ userId: null, values: null, status: 'inactive' });
    const listeners = new Set();

    function publish(account, record, status) {
        if (account !== active) return;
        const values = account ? Object.freeze({
            ...DEFAULT_PREFERENCES, ...record.remote, ...pendingValues(record),
        }) : null;
        snapshot = Object.freeze({ userId: account?.userId ?? null, values, status });
        for (const listener of listeners) {
            try { listener(snapshot); }
            catch (error) { globalThis.reportError?.(error); }
        }
    }

    async function synchronize(account) {
        if (account !== active) return;
        const { client, userId, controller } = account;
        let record = await storage.read(userId).catch(() => account.record);
        if (account !== active) return;
        account.record = record;
        const pending = pendingValues(record);
        const hasPending = Object.keys(pending).length > 0;
        publish(account, record, hasPending ? 'pending' : 'local');
        if (!isOnline() || account !== active) return;

        try {
            const query = hasPending
                ? client.rpc('sigma_save_preferences', {
                    p_user_id: userId, ...Object.fromEntries(Object.entries(pending).map(([field, value]) => ['p_' + field, value])),
                }).abortSignal(controller.signal).single()
                : client.from('user_preferences').select('user_id,color_mode,route_theme')
                    .eq('user_id', userId).abortSignal(controller.signal).maybeSingle();
            const { data, error } = await query;
            if (error || (data && data.user_id !== userId) || (hasPending && !data)) {
                throw new Error('No se pudieron confirmar las preferencias.');
            }
            if (account !== active) return;
            const cache = current => ({
                remote: data ? valuesFrom(data) : null,
                pending: Object.fromEntries(Object.entries(current.pending)
                    .filter(([field, entry]) => entry.revision !== record.pending[field]?.revision)),
            });
            const next = await storage.change(userId, cache).catch(error => {
                if (hasPending) throw error;
                return cache(account.record);
            });
            account.record = next;
            publish(account, next, Object.keys(next.pending).length ? 'pending' : 'synced');
        } catch {
            publish(account, account.record, 'error');
        }
    }

    function sync() {
        const account = active;
        if (!account) return Promise.resolve();
        account.tail = account.tail.then(() => synchronize(account));
        return account.tail;
    }

    function clear() {
        active?.controller.abort();
        active = undefined;
        publish(undefined, null, 'inactive');
    }

    return {
        activate(client, userId) {
            if (typeof userId !== 'string' || !uuidPattern.test(userId)) throw new TypeError('UUID de cuenta inválido.');
            userId = userId.toLowerCase();
            if (active?.userId === userId && active.client === client) return sync();
            active?.controller.abort();
            active = { client, userId, controller: new AbortController(), record: emptyRecord(), tail: Promise.resolve() };
            publish(active, active.record, 'loading');
            return sync();
        },
        clear,
        getSnapshot: () => snapshot,
        subscribe(listener) {
            listeners.add(listener);
            listener(snapshot);
            return () => listeners.delete(listener);
        },
        async update(patch) {
            validatePatch(patch);
            const account = active;
            if (!account) throw new Error('Inicia sesión para cambiar las preferencias.');
            if (!Object.keys(patch).length) return snapshot;
            const revision = globalThis.crypto.randomUUID();
            const edits = Object.fromEntries(Object.entries(patch).map(([field, value]) => [field, { value, revision }]));
            const record = await storage.change(account.userId, current => ({
                ...current, pending: { ...current.pending, ...edits },
            }));
            if (account !== active) return null;
            account.record = record;
            publish(account, record, 'pending');
            void sync();
            return snapshot;
        },
        sync,
    };
}

export const preferences = createPreferences();
