// Run explicitly with node --test. Every HTTP request is handled in memory.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { evaluate, summarize } from '../js/core/engine.js';
import { runIsolationChecks } from './check-supabase-account-isolation.mjs';

const demo01 = '00000000-0000-4000-8000-000000000001';
const demo02 = '00000000-0000-4000-8000-000000000002';
const original = '00000000-0000-4000-8000-000000000011';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const forbidden = (status = 403) => json({ code: '42501', message: 'permission denied' }, status);
const result = (report, name) => report.resultados.find(item => item.prueba === name);
const seedCheck = 'DEMO-02: intento demo idempotente para verificar el aislamiento';

function mockSupabase({ demoMode = 'demo', seedFailure, exposeById = false } = {}) {
    const records = new Map([[original, { id: original, student_id: demo01, responses: [] }]]);
    const seedWrites = [];
    const readsById = [];
    const fetchImpl = async (url, options) => {
        const path = url.pathname;
        const params = url.searchParams;
        const method = options.method;
        const preferred = options.headers.Prefer;
        const payload = options.body ? JSON.parse(options.body) : null;
        if (path === '/auth/v1/token') {
            const second = payload.email.startsWith('demo02');
            return json({ access_token: second ? 'synthetic-token-b' : 'synthetic-token-a',
                user: { email: payload.email, id: second ? demo02 : demo01 } });
        }
        if (!options.headers.Authorization) return forbidden(401);
        const second = options.headers.Authorization === 'Bearer synthetic-token-b';
        const owner = second ? demo02 : demo01;
        if (path === '/rest/v1/students') {
            return json(params.get('id') === `eq.${owner}`
                ? [{ id: owner, code: second ? 'DEMO-02' : 'DEMO-01', mode: second ? demoMode : 'demo', active: true }]
                : []);
        }
        if (path === '/rest/v1/profiles') return json(second ? [] : [{ id: owner, status: 'active' }]);
        if (options.headers['Content-Profile'] === 'sigma_authz') return json({ code: 'PGRST106' }, 406);
        assert.equal(path, '/rest/v1/attempts');
        if (method === 'GET') {
            const lookup = params.get('id');
            if (lookup?.startsWith('eq.')) readsById.push({ owner, id: lookup.slice(3) });
            if (params.has('student_id')) return json([]);
            return json([...records.values()]
                .filter(row => row.student_id === owner || (exposeById && lookup?.startsWith('eq.')))
                .filter(row => !lookup || (lookup.startsWith('eq.') ? row.id === lookup.slice(3) : row.id > lookup.slice(3)))
                .sort((a, b) => a.id.localeCompare(b.id)));
        }
        if (method !== 'POST') return forbidden();
        if (preferred === 'return=minimal,resolution=ignore-duplicates,tx=commit') {
            assert.equal(owner, demo02);
            assert.equal(payload.student_id, demo02);
            assert.equal(params.get('on_conflict'), 'id');
            seedWrites.push(payload);
            if (seedFailure === 'rollback') return new Response(null, { status: 201 });
            if (!records.has(payload.id)) records.set(payload.id, structuredClone(payload));
            if (seedFailure === 'lost_response') throw new Error('Simulated transport loss');
            return new Response(null, { status: 201 });
        }
        assert.equal(preferred, 'return=minimal,tx=rollback');
        assert.notEqual(payload.student_id, owner);
        return json({ code: '42501', message: 'new row violates row-level security policy for table "attempts"' }, 403);
    };
    return { records, seedWrites, readsById, run: seedDemo => runIsolationChecks({
        fetchImpl, seedDemo, getPassword: async () => 'synthetic-password',
    }) };
}

test('sin la opción no persiste un intento y reporta la falta de evidencia cruzada', async () => {
    const mock = mockSupabase();
    const report = await mock.run(false);
    assert.equal(mock.seedWrites.length, 0);
    assert.equal(mock.records.size, 1);
    assert.equal(result(report, 'DEMO-01: intentos ajenos ocultos').estado, 'no_concluyente');
    assert.equal(result(report, 'DEMO-02: intentos ajenos ocultos').estado, 'aprobada');
});

test('el intento de DEMO-02 usa el banco, gana cero XP y confirma ambas direcciones', async () => {
    const mock = mockSupabase();
    const report = await mock.run(true);
    assert.ok(report.resultados.every(item => item.estado === 'aprobada'));
    assert.equal(mock.seedWrites.length, 1);
    const [attempt] = mock.seedWrites;
    const bank = JSON.parse(await readFile(new URL('../data/challenges.json', import.meta.url), 'utf8'));
    const challenge = bank.find(item => item.id === attempt.challenge_id);
    assert.equal(challenge.mode, 'demo');
    assert.equal(attempt.challenge_version, challenge.version);
    assert.equal(attempt.module_id, challenge.moduleId);
    assert.equal(attempt.responses.length, challenge.questions.length);
    for (const [index, response] of attempt.responses.entries()) {
        const question = challenge.questions[index];
        assert.equal(response.questionId, question.id);
        assert.equal(response.competency, question.competency);
        assert.deepEqual(evaluate(question, response.value), { valid: true, correct: false, value: response.value });
    }
    assert.equal(summarize([attempt]).xp, 0);
    assert.deepEqual(mock.readsById.filter(row => row.owner === demo01), [{ owner: demo01, id: attempt.id }]);
    assert.ok(mock.readsById.some(row => row.owner === demo02 && row.id === original));
    assert.equal(result(report, seedCheck).intento_uuid, attempt.id);
});

test('dos ejecuciones conservan el UUID y todos los datos originales', async () => {
    const mock = mockSupabase();
    const first = await mock.run(true);
    const stored = structuredClone(mock.records);
    const second = await mock.run(true);
    assert.equal(result(second, seedCheck).resultado, 'reutilizado');
    assert.equal(result(second, seedCheck).intento_uuid, result(first, seedCheck).intento_uuid);
    assert.equal(mock.seedWrites.length, 1);
    assert.deepEqual(mock.records, stored);
});

test('dos ejecuciones concurrentes pueden confirmar el mismo intento sin sobrescribirlo', async () => {
    const mock = mockSupabase();
    const [first, second] = await Promise.all([mock.run(true), mock.run(true)]);
    assert.equal(mock.records.size, 2);
    assert.equal(result(first, seedCheck).estado, 'aprobada');
    assert.equal(result(second, seedCheck).estado, 'aprobada');
    assert.equal(result(first, seedCheck).intento_uuid, result(second, seedCheck).intento_uuid);
    assert.deepEqual(mock.records.get(original), { id: original, student_id: demo01, responses: [] });
});

test('confirma una escritura con respuesta perdida mediante lectura del mismo UUID', async () => {
    const mock = mockSupabase({ seedFailure: 'lost_response' });
    const report = await mock.run(true);
    assert.equal(result(report, seedCheck).resultado, 'confirmado_tras_respuesta_incierta');
    assert.equal(mock.seedWrites.length, 1);
    assert.equal(mock.records.size, 2);
});

test('una respuesta exitosa sin fila persistida detiene el ejecutor', async () => {
    const mock = mockSupabase({ seedFailure: 'rollback' });
    const report = await mock.run(true);
    assert.equal(report.detenido, true);
    assert.equal(result(report, seedCheck).estado, 'fallida');
    assert.equal(mock.records.size, 1);
});

test('rechaza perfiles que no sean demo antes de persistir', async () => {
    const mock = mockSupabase({ demoMode: 'pilot' });
    const report = await mock.run(true);
    assert.equal(report.detenido, true);
    assert.equal(mock.seedWrites.length, 0);
    assert.equal(mock.records.size, 1);
});

test('detecta visibilidad indebida por UUID aunque el filtro por titular devuelva vacío', async () => {
    const mock = mockSupabase({ exposeById: true });
    const report = await mock.run(true);
    assert.equal(result(report, 'DEMO-01: intentos ajenos ocultos').estado, 'fallida');
    assert.equal(result(report, 'DEMO-02: intentos ajenos ocultos').estado, 'fallida');
});
