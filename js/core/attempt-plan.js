import { selectChallengeQuestions } from './question-bank.js';

export const ATTEMPT_KIND_LABELS = Object.freeze({
    first: 'Primer intento', retry: 'Reintento', transfer: 'Práctica de transferencia',
});

function previousQuestions(attempts, publication) {
    return attempts.flatMap(attempt => attempt.responses.map(response => ({
        questionId: response.questionId,
        bankId: response.bankId,
        questionVersion: response.questionVersion ?? attempt.challengeVersion,
        // The original DEMO publication used the fixed exercises later named "original".
        variantId: response.variantId ?? (publication.id === 'ch-demo-01' && attempt.challengeVersion === 1
            ? 'original' : undefined),
        seenAt: Date.parse(attempt.completedAt) || 0,
    })));
}

export function planAttempt(publication, { attempts = [], presented = [], transfer = false, random = Math.random } = {}) {
    const prior = attempts.filter(attempt => attempt.mode === publication.mode && attempt.challengeId === publication.id);
    const practiceCompleted = prior.some(attempt => attempt.responses.length &&
        attempt.responses[0].attemptKind !== 'transfer');
    if (transfer && (!publication.transferBlueprint || !practiceCompleted)) {
        throw new Error('La transferencia requiere completar primero la práctica del mismo reto.');
    }
    const kind = transfer ? 'transfer' : prior.length || presented.length ? 'retry' : 'first';
    const seen = [...previousQuestions(prior, publication), ...presented].sort((a, b) => a.seenAt - b.seenAt);
    const challenge = transfer ? { ...publication, blueprint: publication.transferBlueprint } : publication;
    return { kind, challenge: selectChallengeQuestions(challenge, random, seen) };
}

// Only question identifiers and times are remembered. Abandoned runs do not
// become results or leave responses in this best-effort, account-scoped store.
export function createPresentationHistory() {
    const memory = new Map();
    function read(key) {
        const buffered = memory.get(key) ?? [];
        try {
            const saved = JSON.parse(globalThis.localStorage.getItem(key) ?? '[]');
            if (Array.isArray(saved)) {
                const byVariant = new Map();
                for (const entry of [...saved, ...buffered]) {
                    if (typeof entry?.questionId !== 'string' || !Number.isFinite(entry.seenAt)) continue;
                    const variant = presentationIdentity(entry);
                    if (!byVariant.has(variant) || entry.seenAt >= byVariant.get(variant).seenAt) byVariant.set(variant, entry);
                }
                return [...byVariant.values()].sort((a, b) => a.seenAt - b.seenAt);
            }
        } catch { /* Storage may be unavailable or contain an old entry. */ }
        return buffered;
    }
    return {
        read: (student, challengeId) => read(presentationKey(student, challengeId)),
        remember(student, challenge, question) {
            const key = presentationKey(student, challenge.id);
            const next = {
                questionId: question.id, bankId: question.bankId,
                questionVersion: question.version ?? challenge.version, variantId: question.variantId,
                seenAt: Date.now(),
            };
            const variant = presentationIdentity(next);
            const entries = read(key).filter(entry => presentationIdentity(entry) !== variant);
            entries.push(next);
            const latest = entries.slice(-120);
            memory.set(key, latest);
            try { globalThis.localStorage.setItem(key, JSON.stringify(latest)); }
            catch { /* Keep the current session usable without browser storage. */ }
        },
        clearMemory() { memory.clear(); },
    };
}

function presentationIdentity({ questionId, bankId, questionVersion, variantId }) {
    return JSON.stringify([questionId, bankId, questionVersion, variantId]);
}

function presentationKey({ id, mode }, challengeId) {
    return `sigma-presented-v1:${id}:${mode}:${challengeId}`;
}
