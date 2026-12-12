import { competencies, validateChallenge, validateQuestion } from './engine.js';

const difficulties = new Set(['basica', 'intermedia', 'avanzada']);
const isIdentifier = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,79}$/.test(value);
const isVersion = value => Number.isSafeInteger(value) && value > 0;
const hasCriteria = entry => entry && Object.hasOwn(competencies, entry.competency) &&
    isIdentifier(entry.content) && difficulties.has(entry.difficulty);
const isParameter = value => Number.isFinite(value) ||
    (Array.isArray(value) && value.length > 0 && value.every(Number.isFinite));
const copyParameters = parameters => Object.fromEntries(Object.entries(parameters ?? {})
    .map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));

function selectFamilies(challenge, random) {
    const used = new Set();
    return challenge.blueprint.map(slot => {
        const candidates = challenge.bank.questions.filter(question => !used.has(question.id) &&
            question.competency === slot.competency && question.content === slot.content &&
            question.difficulty === slot.difficulty);
        if (!candidates.length) throw new Error('El banco no cubre la selección sin duplicar preguntas.');
        const selected = candidates[Math.floor(random() * candidates.length)];
        used.add(selected.id);
        return selected;
    });
}

function materialize(family, variant, bank) {
    const { id: variantId, parameters, type, prompt, answer, feedback, options, tolerance } = variant;
    return {
        id: family.id, version: variant.version ?? family.version, competency: family.competency,
        content: family.content, difficulty: family.difficulty,
        bankId: bank.id, bankVersion: bank.version, variantId, parameters: copyParameters(parameters),
        sourceQuestionId: variant.sourceQuestionId, sourceDifficulty: variant.sourceDifficulty,
        type, prompt, answer, feedback, options, tolerance,
    };
}

export function validatePublishedChallenge(challenge) {
    if (!Object.hasOwn(challenge ?? {}, 'bank') && !Object.hasOwn(challenge ?? {}, 'blueprint')) {
        return validateChallenge(challenge);
    }
    const { bank, blueprint } = challenge;
    if (!isIdentifier(challenge.id) || !isVersion(challenge.version) || !isIdentifier(challenge.moduleId) ||
        typeof challenge.title !== 'string' || !challenge.title.trim() || !['demo', 'pilot'].includes(challenge.mode) ||
        !isIdentifier(bank?.id) || !isVersion(bank.version) || bank.mode !== challenge.mode ||
        !Array.isArray(bank.questions) || !bank.questions.length ||
        !Array.isArray(blueprint) || !blueprint.length || !blueprint.every(hasCriteria) ||
        Object.hasOwn(challenge, 'questions')) throw new Error('Contrato de banco inválido.');
    const families = new Set();
    for (const family of bank.questions) {
        if (!hasCriteria(family) || !isIdentifier(family.id) || !isVersion(family.version) ||
            families.has(family.id) || !Array.isArray(family.variants) || !family.variants.length) {
            throw new Error('Familia de preguntas inválida o duplicada.');
        }
        families.add(family.id);
        const variants = new Set();
        for (const variant of family.variants) {
            if (!isIdentifier(variant?.id) || variants.has(variant.id) ||
                (variant.version !== undefined && !isVersion(variant.version)) ||
                !variant.parameters || typeof variant.parameters !== 'object' || Array.isArray(variant.parameters) ||
                Object.entries(variant.parameters).some(([key, value]) => !isIdentifier(key) || !isParameter(value))) {
                throw new Error('Variante o parámetros inválidos.');
            }
            variants.add(variant.id);
            validateQuestion(materialize(family, variant, bank));
        }
    }
    selectFamilies(challenge, () => 0);
    if (challenge.transferBlueprint !== undefined) {
        if (!Array.isArray(challenge.transferBlueprint) || !challenge.transferBlueprint.length ||
            !challenge.transferBlueprint.every(hasCriteria)) throw new Error('Pauta de transferencia inválida.');
        selectFamilies({ ...challenge, blueprint: challenge.transferBlueprint }, () => 0);
    }
    return challenge;
}

function selectVariant(family, bank, presented, random) {
    const earlier = presented.filter(question => question.questionId === family.id &&
        (!question.bankId || question.bankId === bank.id));
    const indexOf = variant => earlier.findLastIndex(question => question.variantId === variant.id &&
        question.questionVersion === (variant.version ?? family.version));
    const oldest = Math.min(...family.variants.map(indexOf));
    const candidates = family.variants.filter(variant => indexOf(variant) === oldest);
    return candidates[Math.floor(random() * candidates.length)];
}

// Sample once per attempt from a validated publication.
export function selectChallengeQuestions(challenge, random = Math.random, presented = []) {
    if (!challenge.bank) return challenge;
    const questions = selectFamilies(challenge, random).map(family =>
        materialize(family, selectVariant(family, challenge.bank, presented, random), challenge.bank));
    return { ...challenge, questions };
}

export function questionEvidence(question, challengeVersion) {
    const { type, prompt, options, answer, tolerance, feedback } = question;
    return {
        questionId: question.id, competency: question.competency,
        questionVersion: question.version ?? challengeVersion,
        ...(question.bankId ? {
            bankId: question.bankId, bankVersion: question.bankVersion,
            content: question.content, difficulty: question.difficulty, variantId: question.variantId,
        } : {}),
        ...(question.sourceQuestionId ? { sourceQuestionId: question.sourceQuestionId, sourceDifficulty: question.sourceDifficulty } : {}),
        parameters: copyParameters(question.parameters),
        questionSnapshot: type === 'choice'
            ? { type, prompt, options: options.map(({ id, text }) => ({ id, text })), answer, feedback }
            : { type, prompt, answer, tolerance: tolerance ?? 0, feedback },
    };
}
