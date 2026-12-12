import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { summarize } from '../js/core/engine.js';
import { getAttempts, markAttemptSyncError, saveAttempt } from '../js/core/storage.js';
import { createAttemptSync, syncAttempts } from '../js/core/sync.js';

const student = { id: randomUUID(), code: 'DEMO-01', mode: 'demo' };

function makeAttempt() {
    return {
        id: randomUUID(), studentId: student.id, studentCode: student.code, mode: student.mode,
        moduleId: 'module', challengeId: 'challenge', challengeVersion: 1,
        startedAt: '2026-01-01T10:00:00.000Z', completedAt: '2026-01-01T10:01:00.000Z',
        responses: [
            { questionId: 'q1', competency: 'interpretacion', value: 'a', correct: true, responseMs: 500 },
            { questionId: 'q2', competency: 'formulacion', value: 3.25, correct: false, responseMs: 1700 },
        ],
    };
}

function localDatabase({ name = `sigma-demo-auth-v1-${student.id}`, records = [], beforeCommit } = {}) {
    let rows = new Map(records.map(row => [row.id, structuredClone(row)]));
    return {
        name,
        transaction(storeName, mode) {
            assert.equal(storeName, 'attempts');
            const transaction = {};
            const staged = new Map(rows);
            let pending = 0;
            let aborted = false;
            function queue(operation) {
                const request = {};
                pending++;
                queueMicrotask(async () => {
                    if (aborted) return;
                    try {
                        request.result = structuredClone(operation());
                        request.onsuccess?.();
                        if (--pending === 0 && mode === 'readwrite') {
                            if (beforeCommit) await beforeCommit();
                            rows = staged;
                            transaction.oncomplete();
                        }
                    } catch (error) {
                        aborted = true;
                        transaction.error = error;
                        transaction.onabort();
                    }
                });
                return request;
            }
            const store = {
                add: row => queue(() => {
                    if (staged.has(row.id)) throw new Error('ConstraintError');
                    staged.set(row.id, structuredClone(row));
                }),
                put: row => queue(() => { staged.set(row.id, structuredClone(row)); }),
                get: id => queue(() => staged.get(id)),
                index: (name) => {
                    assert.equal(name, 'studentCode');
                    return { getAll: code => queue(() => [...staged.values()].filter(row => row.studentCode === code)) };
                },
            };
            transaction.objectStore = () => store;
            return transaction;
        },
    };
}

function remoteDatabase({ account = student, accessToken = 'test-access-token', rows = new Map() } = {}) {
    const calls = [];
    const faults = { upload: null, read: null };
    const success = data => ({ data, error: null, status: 200 });
    const client = {
        auth: { getSession: async () => ({ data: { session: { user: account, access_token: accessToken } } }) },
        schema(name) {
            assert.equal(name, 'public');
            return {
                from(relation) {
                    assert.equal(relation, 'attempts');
                    const filters = {};
                    let payload, cursor, single, signal;
                    const builder = {
                        upsert(row, options) {
                            assert.deepEqual(options, { onConflict: 'id', ignoreDuplicates: true });
                            payload = row;
                            return this;
                        },
                        select(columns) {
                            assert.equal(columns, 'id,student_id,module_id,challenge_id,challenge_version,started_at,completed_at,responses');
                            return this;
                        },
                        eq(column, value) { filters[column] = value; return this; },
                        gt(column, value) { assert.equal(column, 'id'); cursor = value; return this; },
                        order(column) { assert.equal(column, 'id'); return this; },
                        limit(size) { assert.equal(size, 200); return this; },
                        maybeSingle() { single = true; return this; },
                        setHeader(name, value) {
                            assert.equal(name, 'Authorization');
                            assert.equal(value, `Bearer ${accessToken}`);
                            return this;
                        },
                        abortSignal(value) { signal = value; return this; },
                        async retry(value) {
                            assert.equal(value, false);
                            signal.throwIfAborted();
                            if (payload) {
                                assert.equal(payload.student_id, student.id);
                                calls.push({ type: 'upload', payload });
                                if (faults.upload) return faults.upload(payload);
                                if (rows.has(payload.id)) return success(null);
                                rows.set(payload.id, structuredClone(payload));
                                return success(payload);
                            }
                            assert.equal(filters.student_id, student.id);
                            calls.push({ type: 'read', cursor, id: filters.id });
                            if (faults.read) return faults.read({ cursor, id: filters.id });
                            if (single) return success(rows.get(filters.id) ?? null);
                            const sorted = [...rows.values()].filter(row => row.student_id === filters.student_id)
                                .sort((a, b) => a.id.localeCompare(b.id));
                            return success(sorted.filter(row => !cursor || row.id > cursor).slice(0, 1));
                        },
                    };
                    return builder;
                },
            };
        },
    };
    return { client, calls, rows, faults };
}

function sync(db, remote, online = true) {
    return syncAttempts({ client: remote.client, db, student, signal: new AbortController().signal, online });
}

test('Guarda como pendiente, incluso sin conexión, y conserva el UUID y los datos al enviar', async () => {
    const db = localDatabase();
    const remote = remoteDatabase();
    const attempt = makeAttempt();
    Object.assign(attempt.responses[1], {
        questionVersion: 1, bankId: 'fixture-demo', bankVersion: 2, variantId: 'fixture-24',
        parameters: { total: 24 }, questionSnapshot: {
            type: 'numeric', prompt: 'Pregunta sintética', answer: 3.25, tolerance: 0, feedback: 'Explicación sintética',
        },
    });
    const saved = await saveAttempt(db, attempt);
    assert.equal(saved.syncStatus, 'pending');
    assert.deepEqual(await sync(db, remote, false), { attempts: [saved], status: 'offline', retry: false });
    assert.equal(remote.calls.length, 0);

    const result = await sync(db, remote);
    assert.deepEqual(result, { attempts: [{ ...attempt, syncStatus: 'synced' }], status: 'synced', retry: false });
    assert.deepEqual(remote.rows.get(attempt.id), {
        id: attempt.id, student_id: student.id, module_id: attempt.moduleId,
        challenge_id: attempt.challengeId, challenge_version: attempt.challengeVersion,
        started_at: attempt.startedAt, completed_at: attempt.completedAt, responses: attempt.responses,
    });
});

test('El guardado local espera que la transacción se complete', async () => {
    const gate = Promise.withResolvers();
    const db = localDatabase({ beforeCommit: () => gate.promise });
    let finished = false;
    const saving = saveAttempt(db, makeAttempt()).then(() => { finished = true; });
    assert.deepEqual(await getAttempts(db, student), []);
    assert.equal(finished, false);
    gate.resolve();
    await saving;
    assert.equal((await getAttempts(db, student)).length, 1);
});

test('Si falla la transacción local, el intento no queda disponible para enviar', async () => {
    const db = localDatabase({ beforeCommit: () => { throw new Error('QuotaExceededError'); } });
    const remote = remoteDatabase();
    await assert.rejects(saveAttempt(db, makeAttempt()), /QuotaExceededError/);
    const result = await sync(db, remote);
    assert.deepEqual(result.attempts, []);
    assert.ok(remote.calls.every(call => call.type === 'read'));
});

test('Un segundo navegador recupera todas las páginas y consolida el progreso sin duplicar', async () => {
    const firstBrowser = localDatabase();
    const secondBrowser = localDatabase();
    const remote = remoteDatabase();
    const attempts = [makeAttempt(), makeAttempt()];
    for (const attempt of attempts) await saveAttempt(firstBrowser, attempt);
    await sync(firstBrowser, remote);

    const firstRead = await sync(secondBrowser, remote);
    const secondRead = await sync(secondBrowser, remote);
    assert.deepEqual(firstRead, secondRead);
    assert.deepEqual(new Set(secondRead.attempts.map(attempt => attempt.id)), new Set(attempts.map(attempt => attempt.id)));
    assert.equal(summarize(secondRead.attempts).xp, 20);
    assert.deepEqual(summarize(secondRead.attempts).competencies[0], { id: 'interpretacion', total: 2, correct: 2 });
    assert.equal(remote.calls.filter(call => call.type === 'upload').length, 2);
    assert.ok(remote.calls.some(call => call.cursor));
    assert.deepEqual((await sync(secondBrowser, remote, false)).attempts, secondRead.attempts);
});

test('Recupera un envío cuya respuesta se perdió, confirma el UUID existente y preserva el registro remoto', async () => {
    const db = localDatabase();
    const remote = remoteDatabase();
    const attempt = makeAttempt();
    await saveAttempt(db, attempt);
    remote.faults.upload = payload => {
        remote.rows.set(payload.id, { ...payload, responses: [{ ...payload.responses[0], responseMs: 1 }] });
        return { error: {}, status: 0 };
    };
    const failure = await sync(db, remote);
    assert.equal(failure.retry, true);
    assert.equal(failure.status, 'error');
    assert.equal(failure.attempts[0].syncStatus, 'error');
    assert.deepEqual(failure.attempts[0].responses, attempt.responses);

    remote.faults.upload = null;
    const recovered = await sync(db, remote);
    assert.equal(recovered.status, 'synced');
    assert.equal(recovered.attempts.length, 1);
    assert.equal(recovered.attempts[0].responses[0].responseMs, 1);
    assert.equal(summarize(recovered.attempts).xp, 10);
    assert.equal(remote.rows.size, 1);
    assert.ok(remote.calls.some(call => call.type === 'read' && call.id === attempt.id));
    await markAttemptSyncError(db, attempt.id);
    assert.equal((await getAttempts(db, student))[0].syncStatus, 'synced');
});

test('Conserva los intentos cuando falla la lectura y conserva evidencia local ante un rechazo de escritura', async () => {
    const db = localDatabase();
    const remote = remoteDatabase();
    await saveAttempt(db, makeAttempt());
    await sync(db, remote);
    await saveAttempt(db, makeAttempt());
    remote.faults.upload = () => ({ error: {}, status: 403 });
    remote.faults.read = () => ({ error: {}, status: 503 });

    const result = await sync(db, remote);
    assert.equal(result.status, 'error');
    assert.equal(result.retry, true);
    assert.deepEqual(result.attempts.map(attempt => attempt.syncStatus).sort(), ['error', 'synced']);
    assert.equal(summarize(result.attempts).xp, 20);
    assert.equal(remote.rows.size, 1);
});

test('Reintenta automáticamente un fallo temporal con la pestaña activa', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const db = localDatabase();
    await saveAttempt(db, makeAttempt());
    const remote = remoteDatabase();
    remote.faults.upload = () => ({ error: {}, status: 503 });
    const completed = Promise.withResolvers();
    const controller = createAttemptSync({
        client: remote.client, db, student,
        onUpdate(result) { if (result.status === 'synced') completed.resolve(result); },
    });
    t.after(() => controller.stop());

    await controller.refresh();
    assert.equal((await getAttempts(db, student))[0].syncStatus, 'error');
    remote.faults.upload = null;
    t.mock.timers.tick(2000);
    assert.equal((await completed.promise).attempts[0].syncStatus, 'synced');
});

test('Bloquea bases antiguas o ajenas, y evita solicitudes si la sesión cambió de cuenta', async () => {
    const remote = remoteDatabase();
    await assert.rejects(sync(localDatabase({ name: 'sigma-demo-v1' }), remote), /otra cuenta/);
    await assert.rejects(sync(localDatabase({ name: `sigma-demo-auth-v1-${randomUUID()}` }), remote), /otra cuenta/);
    assert.equal(remote.calls.length, 0);

    const db = localDatabase();
    await saveAttempt(db, makeAttempt());
    const otherSession = remoteDatabase({ account: { ...student, id: randomUUID() } });
    const result = await sync(db, otherSession);
    assert.equal(result.status, 'error');
    assert.equal(result.attempts[0].syncStatus, 'pending');
    assert.equal(otherSession.calls.length, 0);
});

test('Recupera intentos previos de la cuenta autenticada que aún no tienen estado', async () => {
    const { studentId, ...previouslySaved } = makeAttempt();
    const db = localDatabase({ records: [previouslySaved] });
    const remote = remoteDatabase();
    const result = await sync(db, remote);
    assert.equal(result.attempts[0].studentId, studentId);
    assert.equal(result.attempts[0].syncStatus, 'synced');
    assert.equal(remote.rows.size, 1);
});

test('Rechaza un registro remoto si su propietario no coincide con la cuenta', async () => {
    const db = localDatabase();
    const remote = remoteDatabase();
    remote.faults.read = () => ({ data: [{ id: randomUUID(), student_id: randomUUID() }], status: 200 });
    const result = await sync(db, remote);
    assert.equal(result.status, 'error');
    assert.deepEqual(await getAttempts(db, student), []);
});
