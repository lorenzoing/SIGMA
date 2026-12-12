import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createPresentationHistory, planAttempt } from '../js/core/attempt-plan.js';
import { loadChallengeCatalog } from '../js/core/challenge-catalog.js';
import { evaluate } from '../js/core/engine.js';
import { adaptPedagogicalDraft } from '../js/core/pedagogical-draft.js';
import { questionEvidence } from '../js/core/question-bank.js';
import { getChallengeGuide } from '../js/ui/challenge-guide.js';
import { localBankRequired, readLocalPedagogicalBank } from './helpers/pedagogical-bank.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [source, moduleIndex, demo] = await Promise.all([
    readLocalPedagogicalBank(),
    readJson('../data/modules-pilot.json'),
    readJson('../data/challenges.json'),
]);
const draft = source && adaptPedagogicalDraft(source);
const draftTest = (name, run) => test(name, { skip: draft ? false : localBankRequired }, run);

draftTest('Adapta cinco módulos, treinta familias y sesenta variantes sin publicar preguntas piloto', async () => {
    assert.deepEqual(draft.modules, moduleIndex);
    assert.equal(draft.challenges.length, 5);
    const families = draft.challenges.flatMap(challenge => challenge.bank.questions);
    assert.equal(new Set(families.map(family => family.id)).size, 30);
    assert.equal(families.flatMap(family => family.variants).length, 60);
    const publicCatalog = await loadChallengeCatalog('pilot', async () => ({ ...draft, challenges: [...draft.challenges, ...demo] }));
    assert.equal(publicCatalog.modules.filter(module => module.status === 'draft').length, 5);
    assert.deepEqual(publicCatalog.challenges, []);

    for (const [index, module] of source.modules.entries()) {
        const publication = draft.challenges[index];
        assert.deepEqual(getChallengeGuide(publication.id, publication.guide).paragraphs, module.guide);
        for (const [levelIndex, level] of module.levels.entries()) {
            for (const [familyIndex, family] of level.families.entries()) {
                const adapted = publication.bank.questions[levelIndex * 2 + familyIndex];
                assert.equal(adapted.id, family.id);
                for (const [variantIndex, variant] of family.variants.entries()) {
                    const { id, variant_id, difficulty, family_id, competency, content, ...payload } = variant;
                    assert.equal(family_id, adapted.id);
                    assert.equal(competency, adapted.competency);
                    assert.equal(content, adapted.content);
                    assert.deepEqual(adapted.variants[variantIndex], {
                        ...payload, id: variant_id, sourceQuestionId: id, sourceDifficulty: difficulty,
                    });
                }
            }
        }
    }
});

draftTest('Las claves numéricas y comparaciones de opciones concuerdan con los datos del borrador', () => {
    const arithmetic = {
        valor_descuento: ({ precio, porcentaje }) => precio * porcentaje / 100,
        precio_final: ({ precio, porcentaje }) => precio * (100 - porcentaje) / 100,
        resolver_ecuacion: ({ a, b, c }) => (c - b) / a,
        sustitucion: ({ k, t, x }) => k * (x + t),
        evaluar_funcion: ({ a, b, x }) => a * x + b,
        distancia_velocidad: ({ velocidad, tiempo }) => velocidad * tiempo,
        calcular_area: ({ largo, ancho }) => largo * ancho,
        calcular_perimetro: ({ largo, ancho }) => 2 * (largo + ancho),
        espacio_resultados: ({ favorables, total }, prompt) => {
            const fichas = [...prompt.matchAll(/(\d+) (?:fichas azules|verdes)/g)].map(match => Number(match[1]));
            assert.equal(fichas[0], favorables);
            assert.equal(fichas[0] + fichas[1], total);
            return fichas[0] + fichas[1];
        },
        media_aritmetica: ({ datos }) => datos.reduce((sum, value) => sum + value, 0) / datos.length,
    };
    let numeric = 0;
    for (const challenge of draft.challenges) {
        for (const family of challenge.bank.questions) {
            for (const variant of family.variants) {
                const { parameters: p, options, answer, prompt } = variant;
                if (variant.type === 'numeric') {
                    const expected = arithmetic[family.content](p, prompt);
                    assert.equal(answer, expected, variant.sourceQuestionId);
                    assert.equal(evaluate(variant, String(expected)).correct, true);
                    numeric++;
                } else if (family.content === 'comparar_ofertas') {
                    const a = p.precio_a * (100 - p.descuento_a) / 100;
                    const b = p.precio_b * (100 - p.descuento_b) / 100;
                    assert.ok(a < b);
                    assert.deepEqual(options.find(option => option.id === answer).text.match(/\d[\d.]*/g)
                        .map(value => Number(value.replaceAll('.', ''))), [a, b]);
                } else if (family.content === 'comparar_diseno') {
                    const [a, b] = [p.rectangulo_a, p.rectangulo_b];
                    assert.equal(a[0] + a[1], b[0] + b[1]);
                    assert.deepEqual(options.find(option => option.id === answer).text.match(/\d+/g)
                        .map(Number), [b[0] * b[1], a[0] * a[1]]);
                } else if (family.content === 'probabilidad_simple') {
                    assert.equal(options.find(option => option.id === answer).text, `${p.favorables}/${p.total}`);
                }
            }
        }
    }
    assert.equal(numeric, 20);
});

draftTest('Distingue primer intento, reintento sin repetición inmediata y transferencia explícita', () => {
    const publication = draft.challenges[0];
    const first = planAttempt(publication, { random: () => 0 });
    const responses = first.challenge.questions.map(q => ({ ...questionEvidence(q, publication.version), attemptKind: first.kind }));
    const completed = { mode: publication.mode, challengeId: publication.id, challengeVersion: publication.version, responses };
    const retry = planAttempt(publication, { attempts: [completed], random: () => 0 });
    assert.equal(first.kind, 'first');
    assert.equal(retry.kind, 'retry');
    assert.equal(retry.challenge.questions.length, 6);
    assert.deepEqual(retry.challenge.questions.map(q => q.variantId), Array(6).fill('v2'));
    assert.throws(() => planAttempt(publication, { transfer: true }), /completar primero/);
    const transfer = planAttempt(publication, { attempts: [completed], transfer: true, random: () => 0 });
    assert.equal(transfer.kind, 'transfer');
    assert.deepEqual(transfer.challenge.questions.map(q => [q.difficulty, q.variantId]), [
        ['avanzada', 'v2'], ['avanzada', 'v2'],
    ]);
    assert.equal(planAttempt(publication, { attempts: [{ ...completed, mode: 'demo' }] }).kind, 'first');
    const historic = { mode: 'demo', challengeId: demo[0].id, challengeVersion: 1, responses: [{ questionId: 'demo-q2' }] };
    const demoRetry = planAttempt(demo[1], { attempts: [historic], random: () => 0 });
    assert.equal(demoRetry.challenge.questions[1].variantId, 'total-24');
});

draftTest('Recuerda variantes vistas en un intento abandonado sin mezclar cuentas', t => {
    const items = new Map();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: key => items.get(key), setItem: (key, value) => items.set(key, value) },
    });
    t.after(() => {
        if (original) Object.defineProperty(globalThis, 'localStorage', original);
        else delete globalThis.localStorage;
    });
    const history = createPresentationHistory();
    const publication = draft.challenges[0];
    const student = { id: 'fixture-1', mode: 'pilot' };
    const first = planAttempt(publication, { random: () => 0 });
    history.remember(student, first.challenge, first.challenge.questions[0]);
    const presented = createPresentationHistory().read(student, publication.id);
    const next = planAttempt(publication, { presented, random: () => 0 });
    assert.equal(next.kind, 'retry');
    assert.equal(next.challenge.questions[0].variantId, 'v2');
    assert.equal(next.challenge.questions[1].variantId, 'v1');
    assert.deepEqual(history.read({ ...student, id: 'fixture-2' }, publication.id), []);
});
