import assert from 'node:assert/strict';
import test from 'node:test';
import { createLearningSessions, describeLearningSession } from '../js/core/learning-sessions.js';
import { learningSessionCSVs } from '../js/core/learning-session-csv.js';

const demo = { id: '00000000-0000-4000-8000-000000000001', mode: 'demo' };
const attempt = { attemptId: '00000000-0000-4000-8000-000000000010', attemptKind: 'retry' };
const plan = { moduleId: 'm1', goal: '=Meta sintética', practiceMinutes: 20, reviewMinutes: 5 };
const finish = { goalAssessment: 'partial', reflection: '  =Reflexión sintética' };

function fakeIndexedDB(t) {
    const databases = new Map();
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
        open(name) {
            const request = {};
            const rows = databases.get(name) ?? new Map();
            databases.set(name, rows);
            queueMicrotask(() => {
                request.result = {
                    close() {},
                    transaction() {
                        const tx = { objectStore: () => ({
                            getAll() {
                                const read = {};
                                queueMicrotask(() => {
                                    read.result = structuredClone([...rows.values()]);
                                    read.onsuccess();
                                });
                                return read;
                            },
                            get(id) {
                                const read = {};
                                queueMicrotask(() => {
                                    read.result = structuredClone(rows.get(id));
                                    read.onsuccess();
                                });
                                return read;
                            },
                            put(record) {
                                rows.set(record.id, structuredClone(record));
                                queueMicrotask(() => tx.oncomplete());
                            },
                        }), abort: () => tx.onabort() };
                        return tx;
                    },
                };
                request.onsuccess();
            });
            return request;
        },
    } });
    t.after(() => { delete globalThis.indexedDB; });
}

test('Recupera un plan interrumpido, aísla el almacenamiento y separa declaraciones de interacciones', async t => {
    fakeIndexedDB(t);
    const options = { student: demo, online: () => false };
    const first = createLearningSessions(options);
    const session = await first.begin(plan);
    await first.recordGuideOpen(session.id);
    await first.recordAttemptStarted(session.id, attempt);
    first.close();
    await assert.rejects(first.list());

    const reopened = createLearningSessions(options);
    const recovered = await reopened.recover('m1');
    assert.equal(recovered.id, session.id);
    await reopened.recordAttemptCompleted(session.id, attempt);
    await reopened.recordAttemptCompleted(session.id, attempt);
    const completed = await reopened.finish(session.id, finish);
    await reopened.finish(session.id, finish);
    assert.equal(completed.events.length, 5);
    assert.equal(await reopened.recover('m1'), null);
    const summary = describeLearningSession(completed);
    assert.deepEqual(summary.declared, { goal: plan.goal, practiceMinutes: 20, reviewMinutes: 5,
        goalAssessment: 'partial', reflection: '=Reflexión sintética' });
    assert.equal(summary.interactions.guideOpens, 1);
    assert.equal(summary.interactions.retriesCompleted, 1);
    assert.deepEqual(summary.observed.completedAttemptIds, [attempt.attemptId]);
    assert.equal(summary.pending, true);
    assert.deepEqual(await createLearningSessions({ ...options, student: { ...demo, mode: 'pilot' } }).list(), []);
    assert.deepEqual(await createLearningSessions({
        ...options, student: { ...demo, id: '00000000-0000-4000-8000-000000000002' },
    }).list(), []);
    const csv = learningSessionCSVs([completed], { mode: 'demo' });
    assert.match(csv.sessions, /declared_reflection/);
    assert.match(csv.sessions, /"'=Reflexión sintética"/);
    assert.match(csv.events, /"interaction","guide_opened"/);
    assert.doesNotMatch(learningSessionCSVs([completed], { mode: 'pilot' }).sessions, /Reflexión/);
});

test('Reintenta un evento cuyo servidor ya confirmó y recupera la sesión desde otro almacenamiento', async () => {
    let online = false;
    let loseReply = true;
    const server = new Map();
    const calls = [];
    const local = () => {
        const rows = new Map();
        return { list: async () => structuredClone([...rows.values()]), close() {},
            change: async (id, mutate) => {
                const record = mutate(structuredClone(rows.get(id)));
                rows.set(id, structuredClone(record));
                return record;
            } };
    };
    const remote = async () => ({
        async push(session, event) {
            calls.push(event.id);
            const row = server.get(session.id) ?? { ...session, events: [] };
            if (!row.events.some(item => item.id === event.id)) row.events.push({ ...event, pending: false });
            server.set(row.id, row);
            if (loseReply) {
                loseReply = false;
                throw new Error('Respuesta perdida');
            }
        },
        list: async () => { throw new Error('Conexión interrumpida'); },
    });
    const firstStorage = local();
    const service = createLearningSessions({ student: demo, storage: firstStorage, remote, online: () => online });
    const session = await service.begin(plan);
    await service.recordGuideOpen(session.id);
    await service.sync();
    online = true;
    assert.equal(await service.sync(), 'error');
    assert.equal((await service.list())[0].events[0].pending, true);
    assert.equal(await service.sync(), 'error');
    assert.equal(calls[0], calls[1]);
    assert.equal(server.get(session.id).events.length, 2);
    assert.equal((await service.list())[0].events.some(event => event.pending), false);

    const second = createLearningSessions({
        student: demo, storage: local(), remote: async () => ({ list: async () => structuredClone([...server.values()]) }),
    });
    assert.equal(await second.sync(), 'synced');
    assert.equal((await second.recover('m1')).id, session.id);
});
