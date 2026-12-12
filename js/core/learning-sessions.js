import { learningSessionStorage } from './learning-session-storage.js';
import { learningSessionRemote } from './learning-session-remote.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const assessments = new Set(['achieved', 'partial', 'not_achieved']);
const attemptKinds = new Set(['first', 'retry', 'transfer']);
const timestamp = () => new Date().toISOString();
const eventOf = (session, kind) => session.events.find(event => event.kind === kind);
const samePayload = (left, right) => Boolean(left) && Object.keys(left).length === Object.keys(right).length &&
    Object.entries(right).every(([key, value]) => left[key] === value);

function text(value, limit) {
    if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > limit) {
        throw new TypeError('Texto requerido o demasiado largo.');
    }
    return value.trim();
}

function minutes(value) {
    if (!Number.isInteger(value) || value < 0 || value > 240) throw new TypeError('Minutos inválidos.');
    return value;
}

export function describeLearningSession(session) {
    const start = eventOf(session, 'started');
    const end = eventOf(session, 'finished');
    const completed = session.events.filter(event => event.kind === 'attempt_completed');
    return {
        id: session.id, studentId: session.studentId, moduleId: session.moduleId, mode: session.mode,
        observed: {
            startedAt: start?.occurredAt ?? null, completedAt: end?.occurredAt ?? null,
            completedAttemptIds: completed.map(event => event.payload.attemptId),
        },
        declared: { ...start?.payload, ...end?.payload },
        interactions: {
            guideOpens: session.events.filter(event => event.kind === 'guide_opened').length,
            attemptsStarted: session.events.filter(event => event.kind === 'attempt_started').length,
            retriesCompleted: completed.filter(event => event.payload.attemptKind === 'retry').length,
            transfersCompleted: completed.filter(event => event.payload.attemptKind === 'transfer').length,
        },
        pending: session.events.some(event => event.pending),
    };
}

/** One service per verified academic profile. Close it when the account changes. */
export function createLearningSessions({
    client, student, storage, remote = learningSessionRemote, now = timestamp,
    online = () => globalThis.navigator?.onLine !== false,
} = {}) {
    if (!['demo', 'pilot'].includes(student?.mode) || !uuid.test(student?.id ?? '')) {
        throw new TypeError('Perfil académico inválido.');
    }
    student = { id: student.id, mode: student.mode };
    storage ??= learningSessionStorage(student);
    const controller = new AbortController();
    const { signal } = controller;
    let running, again = false;

    function own(session) {
        if (!session || session.studentId !== student.id || session.mode !== student.mode) throw new Error('Sesión no disponible.');
        return session;
    }

    async function cache(session) {
        own(session);
        signal.throwIfAborted();
        await storage.change(session.id, local => {
            if (!local) return session;
            own(local);
            if (local.moduleId !== session.moduleId) throw new Error('Identidad de sesión en conflicto.');
            const received = new Map(session.events.map(event => [event.id, event]));
            const events = local.events.map(event => {
                const confirmed = received.get(event.id);
                if (confirmed && (confirmed.kind !== event.kind || confirmed.occurredAt !== event.occurredAt ||
                    !samePayload(event.payload, confirmed.payload))) throw new Error('Identidad de evento en conflicto.');
                return confirmed ?? event;
            });
            const known = new Set(events.map(event => event.id));
            events.push(...session.events.filter(event => !known.has(event.id)));
            return { ...local, events };
        });
    }

    async function synchronize() {
        if (signal.aborted) return 'closed';
        if (!online()) return 'offline';
        try {
            const transport = await remote(client, student, signal);
            let failed = false;
            for (const session of await storage.list()) {
                own(session);
                for (const event of session.events.filter(event => event.pending)) {
                    try {
                        signal.throwIfAborted();
                        await transport.push(session, event);
                        signal.throwIfAborted();
                        await storage.change(session.id, current => ({
                            ...own(current), events: current.events.map(item => item.id === event.id
                                ? { ...item, pending: false } : item),
                        }));
                    } catch {
                        if (signal.aborted) return 'closed';
                        failed = true;
                        break;
                    }
                }
            }
            for (const session of await transport.list()) await cache(session);
            return failed ? 'error' : 'synced';
        } catch {
            return signal.aborted ? 'closed' : 'error';
        }
    }

    function sync() {
        if (running) {
            again = true;
            return running;
        }
        running = (async () => {
            let status;
            do {
                again = false;
                status = await synchronize();
            } while (again && !signal.aborted);
            return status;
        })().finally(() => { running = undefined; });
        return running;
    }

    globalThis.addEventListener?.('online', sync);

    function event(kind, payload) {
        return { id: crypto.randomUUID(), kind, occurredAt: now(), payload, pending: true };
    }
    async function list() {
        signal.throwIfAborted();
        const result = (await storage.list()).map(own);
        signal.throwIfAborted();
        return result;
    }
    async function append(id, kind, payload) {
        signal.throwIfAborted();
        const result = await storage.change(id, current => {
            signal.throwIfAborted();
            const session = own(current);
            const replay = kind === 'finished' ? eventOf(session, kind) : payload.attemptId &&
                session.events.find(item => item.kind === kind && item.payload.attemptId === payload.attemptId);
            if (replay) {
                if (!samePayload(replay.payload, payload)) throw new Error('Evento en conflicto.');
                return session;
            }
            if (eventOf(session, 'finished')) throw new Error('La sesión ya terminó.');
            if (kind === 'attempt_completed' && !session.events.some(item => item.kind === 'attempt_started' &&
                item.payload.attemptId === payload.attemptId && item.payload.attemptKind === payload.attemptKind)) {
                throw new Error('El intento no inició en esta sesión.');
            }
            return { ...session, events: [...session.events, event(kind, payload)] };
        });
        void sync();
        return result;
    }
    function recordAttempt(id, kind, { attemptId, attemptKind }) {
        if (!uuid.test(attemptId ?? '') || !attemptKinds.has(attemptKind)) throw new TypeError('Intento inválido.');
        return append(id, kind, { attemptId, attemptKind });
    }

    return {
        async begin({ id = crypto.randomUUID(), moduleId, goal, practiceMinutes, reviewMinutes }) {
            signal.throwIfAborted();
            if (!uuid.test(id)) throw new TypeError('UUID de sesión inválido.');
            moduleId = text(moduleId, 100);
            const plan = { goal: text(goal, 1000), practiceMinutes: minutes(practiceMinutes), reviewMinutes: minutes(reviewMinutes) };
            const result = await storage.change(id, current => {
                signal.throwIfAborted();
                if (current) {
                    own(current);
                    if (current.moduleId !== moduleId || !samePayload(eventOf(current, 'started')?.payload, plan)) {
                        throw new Error('UUID de sesión en conflicto.');
                    }
                    return current;
                }
                return { id, studentId: student.id, mode: student.mode, moduleId, events: [event('started', plan)] };
            });
            void sync();
            return result;
        },
        async recover(moduleId) {
            const sessions = await list();
            return sessions.filter(session => session.moduleId === moduleId && !eventOf(session, 'finished'))
                .sort((left, right) => eventOf(right, 'started').occurredAt.localeCompare(eventOf(left, 'started').occurredAt))[0] ?? null;
        },
        list,
        recordGuideOpen: id => append(id, 'guide_opened', {}),
        recordAttemptStarted: (id, attempt) => recordAttempt(id, 'attempt_started', attempt),
        recordAttemptCompleted: (id, attempt) => recordAttempt(id, 'attempt_completed', attempt),
        finish(id, { goalAssessment, reflection }) {
            if (!assessments.has(goalAssessment)) throw new TypeError('Autoevaluación inválida.');
            return append(id, 'finished', { goalAssessment, reflection: text(reflection, 3000) });
        },
        sync,
        close() {
            controller.abort();
            globalThis.removeEventListener?.('online', sync);
            storage.close();
        },
    };
}
