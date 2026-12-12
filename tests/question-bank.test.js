import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadChallengeCatalog } from '../js/core/challenge-catalog.js';
import { toCSV } from '../js/core/csv.js';
import { evaluate } from '../js/core/engine.js';
import { questionEvidence, selectChallengeQuestions, validatePublishedChallenge } from '../js/core/question-bank.js';

const [legacy, publication] = JSON.parse(await readFile(new URL('../data/challenges.json', import.meta.url), 'utf8'));

test('Conserva el reto fijo y materializa variantes que evalúan los mismos criterios', () => {
    assert.equal(selectChallengeQuestions(validatePublishedChallenge(legacy)), legacy);
    const first = selectChallengeQuestions(validatePublishedChallenge(publication), () => 0);
    const last = selectChallengeQuestions(publication, () => .999);
    assert.deepEqual(first.questions.map(q => q.competency), legacy.questions.map(q => q.competency));
    assert.deepEqual(first.questions.map(q => q.prompt), legacy.questions.map(q => q.prompt));
    const variant = last.questions[1];
    assert.equal(variant.variantId, 'total-32');
    assert.equal(variant.parameters.total, 32);
    assert.notEqual(variant.prompt, first.questions[1].prompt);
    assert.equal(evaluate(variant, '24').correct, true);
    assert.equal(evaluate(variant, '15').correct, false);
    assert.match(variant.feedback, /0,75 × 32 = 24/);
    const evidence = questionEvidence(variant, last.version);
    assert.deepEqual(evidence, {
        questionId: 'demo-q2', competency: 'formulacion', questionVersion: 1,
        bankId: 'decisiones-demo', bankVersion: 1, content: 'porcentajes',
        difficulty: 'basica', variantId: 'total-32', parameters: { total: 32, porcentaje: 75 },
        questionSnapshot: { type: 'numeric', prompt: variant.prompt, answer: 24, tolerance: 0, feedback: variant.feedback },
    });
    const csv = toCSV([{ challengeVersion: 2, responses: [{ ...evidence, value: 24, correct: true }] }]);
    assert.match(csv, /"variant_id","content","difficulty","parameters","question_snapshot"/);
    assert.match(csv, /"total-32","porcentajes","basica","\{""total"":32,""porcentaje"":75\}"/);
});

test('Selecciona por competencia, contenido y dificultad sin repetir familias', () => {
    const challenge = structuredClone(publication);
    const slot = challenge.blueprint[1];
    challenge.blueprint = [slot, slot];
    const target = challenge.bank.questions[1];
    for (const [index, mismatch] of [
        { competency: 'argumentacion' }, { content: 'otro' }, { difficulty: 'avanzada' },
    ].entries()) challenge.bank.questions.push({ ...target, ...mismatch, id: 'no-coincide-' + index });
    assert.throws(() => validatePublishedChallenge(challenge), /sin duplicar/);
    challenge.bank.questions.push({ ...target, id: 'segunda-pregunta' });
    const questions = selectChallengeQuestions(validatePublishedChallenge(challenge), () => .99).questions;
    assert.deepEqual(questions.map(question => question.id), ['segunda-pregunta', target.id]);
    const wrongMode = structuredClone(challenge);
    wrongMode.bank.mode = 'pilot';
    assert.throws(() => validatePublishedChallenge(wrongMode), /Contrato/);
});

test('El respaldo offline recupera el catálogo de demostración sin mezclar ámbitos', async () => {
    const stored = new Map();
    const cacheStorage = { open: async () => ({
        put: async (url, response) => stored.set(url.href, response.clone()),
        match: async url => stored.get(url.href)?.clone(),
    }) };
    const options = { cacheStorage, baseUrl: 'https://example.test/sigma/index.html' };
    const pilot = { ...legacy, mode: 'pilot', id: 'fixture-pilot' };
    const source = async () => ({ modules: [], challenges: [legacy, publication, pilot] });
    const demo = await loadChallengeCatalog('demo', source, options);
    assert.deepEqual(demo.challenges.map(challenge => challenge.version), [2, 1]);
    const offline = async () => { throw new Error('sin red'); };
    assert.deepEqual(await loadChallengeCatalog('demo', offline, options), demo);
    assert.deepEqual((await loadChallengeCatalog('pilot', source, options)).challenges, [pilot]);
    assert.equal(stored.size, 1);
    await assert.rejects(loadChallengeCatalog('pilot', offline, options), /sin red/);
});
