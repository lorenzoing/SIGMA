import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openDB } from '../js/core/storage.js';

test('Los intentos autenticados se abren por modo y UUID, fuera de la base de demostración anterior', async t => {
    const open = t.mock.fn(name => {
        const request = { result: { name } };
        queueMicrotask(() => request.onsuccess());
        return request;
    });
    globalThis.indexedDB = { open };
    t.after(() => { delete globalThis.indexedDB; });

    const firstId = randomUUID();
    const secondId = randomUUID();
    const first = await openDB('demo', firstId);
    const second = await openDB('demo', secondId);
    const pilot = await openDB('pilot', firstId);
    assert.equal(first.name, `sigma-demo-auth-v1-${firstId}`);
    assert.equal(second.name, `sigma-demo-auth-v1-${secondId}`);
    assert.equal(pilot.name, `sigma-pilot-auth-v1-${firstId}`);
    await assert.rejects(openDB('demo', 'DEMO-01'), /Identificador de cuenta inválido/);
    await assert.rejects(openDB('demo'), /Identificador de cuenta inválido/);
    assert.equal(open.mock.callCount(), 3);
});
