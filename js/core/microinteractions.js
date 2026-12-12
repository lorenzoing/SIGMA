import { accountRecordStorage } from './learning-session-storage.js';
import { microinteractionRemote } from './microinteraction-remote.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const terminal = record => record && record.state !== 'presented';
const keyFor = (moduleId, order) => `${moduleId}:${order}`;

export function createMicrointeractions({
    client, student, catalog, storage, remote = microinteractionRemote,
    online = () => globalThis.navigator?.onLine !== false, now = () => new Date().toISOString(),
}) {
    if (!uuid.test(student?.id ?? '') || !['demo', 'pilot'].includes(student?.mode)) {
        throw new TypeError('Perfil académico inválido.');
    }
    const { id: studentId, mode } = student;
    const owner = { id: studentId, mode };
    storage ??= accountRecordStorage(`sigma-microinteractions-v1-${mode}-${studentId}`, 'checkpoints');
    const controller = new AbortController();
    const { signal } = controller;
    let running, queued = false;

    function own(record) {
        if (record?.studentId !== studentId || record.mode !== mode) throw new Error('Registro de otra cuenta.');
        return record;
    }
    async function list() {
        signal.throwIfAborted();
        const records = (await storage.list()).map(own);
        signal.throwIfAborted();
        return records;
    }
    function view(record) {
        return {
            record, definition: catalog.get(mode, record.definitionId, record.version) ?? null,
            observed: { presentedAt: record.presentedAt, resolvedAt: record.resolvedAt, receivedAt: record.receivedAt ?? null },
            declared: record.state === 'answered' ? { optionIds: [...record.optionIds] } : null,
        };
    }
    async function merge(confirmed) {
        own(confirmed);
        signal.throwIfAborted();
        await storage.change(confirmed.id, local => {
            signal.throwIfAborted();
            if (!local) return confirmed;
            own(local);
            // A response made while a presentation is in flight stays in the outbox.
            return local.pending && terminal(local) && !terminal(confirmed) ? local : confirmed;
        });
    }
    async function synchronize() {
        if (signal.aborted) return 'closed';
        if (!online()) return 'offline';
        try {
            const transport = await remote(client, owner, signal);
            const pending = (await list()).filter(record => record.pending).sort((a, b) => a.order - b.order);
            let failed = false;
            for (const record of pending) {
                try { await merge(await transport.push(record)); }
                catch {
                    if (signal.aborted) return 'closed';
                    failed = true;
                }
            }
            for (const confirmed of await transport.list()) await merge(confirmed);
            return failed || (await list()).some(record => record.pending) ? 'pending' : 'synced';
        } catch {
            return signal.aborted ? 'closed' : 'error';
        }
    }
    function sync() {
        if (running) {
            queued = true;
            return running;
        }
        running = (async () => {
            let status;
            do {
                queued = false;
                status = await synchronize();
            } while (queued && !signal.aborted);
            return status;
        })().finally(() => { running = undefined; });
        return running;
    }
    globalThis.addEventListener?.('online', sync);

    async function resolve(recordId, state, answer) {
        signal.throwIfAborted();
        const result = await storage.change(recordId, current => {
            signal.throwIfAborted();
            own(current);
            if (terminal(current)) return current;
            const definition = catalog.get(mode, current.definitionId, current.version);
            if (state === 'answered' && !definition) throw new Error('Falta la versión de la microinteracción.');
            return {
                ...current, state, optionIds: state === 'skipped' ? null : catalog.validateAnswer(definition, answer),
                resolvedAt: now(), pending: true,
            };
        });
        if (result.pending) void sync();
        return view(result);
    }

    return {
        async trigger({ moduleId, levelId, moment, walkthroughKind }) {
            if (walkthroughKind !== 'first') return null;
            const steps = catalog.forModule(mode, moduleId);
            const step = steps.find(item => item.levelId === levelId && item.moment === moment);
            if (!step) return null;
            const records = await list();
            const id = keyFor(moduleId, step.order);
            if (records.some(record => record.id === id) ||
                steps.some(item => item.order < step.order &&
                    !terminal(records.find(record => record.id === keyFor(moduleId, item.order))))) return null;
            let created = false;
            const record = await storage.change(id, current => {
                signal.throwIfAborted();
                if (current) return own(current);
                created = true;
                return {
                    id, studentId, mode, moduleId, levelId, moment,
                    order: step.order, dimension: step.dimension, format: step.format,
                    definitionId: step.id, version: step.version,
                    presentedAt: now(), resolvedAt: null, state: 'presented', optionIds: null, pending: true,
                };
            });
            if (!created) return null;
            void sync();
            return view(record);
        },
        async recover({ moduleId, walkthroughKind }) {
            if (walkthroughKind !== 'first') return null;
            const record = (await list()).find(item => item.moduleId === moduleId && !terminal(item));
            return record ? view(record) : null;
        },
        answer: (id, optionIds) => resolve(id, 'answered', optionIds),
        skip: id => resolve(id, 'skipped'),
        async journal() {
            return (await list()).filter(terminal)
                .sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt)).map(view);
        },
        sync,
        close() {
            controller.abort();
            globalThis.removeEventListener?.('online', sync);
            storage.close();
        },
    };
}
