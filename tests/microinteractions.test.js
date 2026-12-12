import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createMicrointeractionCatalog, microinteractionFormats } from '../js/core/microinteraction-catalog.js';
import { createMicrointeractions } from '../js/core/microinteractions.js';
import { adaptPedagogicalDraft } from '../js/core/pedagogical-draft.js';
import { localBankRequired, readLocalPedagogicalBank } from './helpers/pedagogical-bank.js';

const read = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
const source = await read('../data/microinteractions.json');
const catalog = createMicrointeractionCatalog(source);
const student = { id: '00000000-0000-4000-8000-000000000001', mode: 'pilot' };
const first = { moduleId: 'pil-m1', levelId: 1, moment: 'before', walkthroughKind: 'first' };
const time = { ...first, moment: 'after' };

function records() {
    const rows = new Map();
    return {
        list: async () => structuredClone([...rows.values()]),
        async change(id, mutate) {
            const next = mutate(structuredClone(rows.get(id)));
            rows.set(id, structuredClone(next));
            return next;
        },
        close() {},
    };
}

const pedagogicalSource = await readLocalPedagogicalBank();
test('Los hitos usan los tres niveles reales del banco', { skip: pedagogicalSource ? false : localBankRequired }, () => {
    const bank = adaptPedagogicalDraft(pedagogicalSource);
    for (const module of bank.challenges) {
        assert.deepEqual(module.levels.map(level => [level.id, level.blueprint.length]), [[1, 2], [2, 2], [3, 2]]);
        assert.deepEqual(catalog.forModule('pilot', module.moduleId).map(step => [step.levelId, step.moment]), [
            [1, 'before'], [1, 'after'], [2, 'after'], [3, 'after'],
        ]);
    }
});

test('Los formatos de microinteracción son extensibles', () => {
    const extra = structuredClone(source);
    extra.templates.m1_goal_v2.format = 'custom';
    const extended = createMicrointeractionCatalog(extra, { ...microinteractionFormats, custom: ids => ids.length === 2 });
    assert.equal(extended.forModule('pilot', 'pil-m1')[0].format, 'custom');
    assert.deepEqual(extended.validateAnswer(extended.forModule('pilot', 'pil-m1')[0], ['solve', 'explain']), ['solve', 'explain']);
});

test('Presenta una vez, recupera el pendiente y registra la omisión sin declaración', async () => {
    const storage = records();
    const options = { student, catalog, storage, online: () => false };
    const initial = createMicrointeractions(options);
    assert.equal(await initial.trigger({ ...first, walkthroughKind: 'retry' }), null);
    assert.equal(await initial.trigger({ ...first, walkthroughKind: 'transfer' }), null);
    assert.equal(await initial.trigger(time), null);
    const shown = await initial.trigger(first);
    assert.equal(shown.record.state, 'presented');
    assert.equal(await initial.trigger(first), null);
    initial.close();
    const reopened = createMicrointeractions(options);
    assert.deepEqual(await reopened.recover(first), shown);
    assert.equal(await reopened.recover({ ...first, walkthroughKind: 'retry' }), null);
    const skipped = await reopened.skip(shown.record.id);
    assert.equal(skipped.record.state, 'skipped');
    assert.equal(skipped.declared, null);
    assert.ok(skipped.observed.resolvedAt);
    assert.equal(await reopened.trigger(first), null);
    const estimate = await reopened.trigger(time);
    await assert.rejects(reopened.answer(estimate.record.id, ['nonexistent']), /Selección/);
    const answered = await reopened.answer(estimate.record.id, ['ten']);
    assert.deepEqual(answered.declared, { optionIds: ['ten'] });
    assert.equal((await reopened.journal()).length, 2);
    assert.equal((await reopened.trigger({ ...time, levelId: 2 })).definition.format, 'perceived_autonomy');
});

test('Reenvía la misma etapa al reconectar y conserva la separación entre cuentas y modos', async () => {
    const storage = records();
    const server = new Map();
    let connected = false;
    let loseReply = true;
    const remote = async () => ({
        async push(record) {
            const confirmed = server.get(record.id) ?? { ...record, pending: false };
            server.set(record.id, confirmed);
            if (loseReply) { loseReply = false; throw new Error('respuesta perdida'); }
            return confirmed;
        },
        async list() {
            if (server.size && !connected) throw new Error('sin conexión');
            return [...server.values()];
        },
    });
    const client = createMicrointeractions({ student, catalog, storage, remote, online: () => connected });
    const pending = await client.trigger(first);
    await client.answer(pending.record.id, ['solve']);
    await client.sync();
    connected = true;
    await client.sync();
    assert.equal(await client.sync(), 'synced');
    assert.equal(server.size, 1);
    const nextDevice = createMicrointeractions({ student, catalog, storage: records(), remote });
    await nextDevice.sync();
    assert.equal(await nextDevice.trigger(first), null);
    assert.deepEqual((await nextDevice.journal())[0].declared, { optionIds: ['solve'] });
    const other = createMicrointeractions({ student: { ...student, id: '00000000-0000-4000-8000-000000000002' },
        catalog, storage: records(), remote });
    assert.equal(await other.sync(), 'error');
    assert.deepEqual(await other.journal(), []);
    const demo = createMicrointeractions({ student: { ...student, mode: 'demo' }, catalog, storage: records(), online: () => false });
    assert.equal(await demo.trigger(first), null);
});
