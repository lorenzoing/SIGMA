import { cacheRemoteAttempts, getAttempts, markAttemptSyncError } from './storage.js';

const ATTEMPT_COLUMNS = 'id,student_id,module_id,challenge_id,challenge_version,started_at,completed_at,responses';
const PAGE_SIZE = 200;

class RequestError extends Error {
    constructor(status) {
        super('No se pudo sincronizar el intento con Supabase.');
        this.status = status;
        this.retryable = [0, 408, 429].includes(status) || status >= 500;
    }
}

async function request(query, token, signal) {
    signal.throwIfAborted();
    const { data, error, status } = await query
        .setHeader('Authorization', `Bearer ${token}`)
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(10000)]))
        .retry(false);
    signal.throwIfAborted();
    if (error) throw new RequestError(status ?? 0);
    return data;
}

function localAttempt(row, student) {
    if (row?.student_id !== student.id || typeof row.id !== 'string' ||
        !Array.isArray(row.responses) || row.responses.some(response => typeof response?.correct !== 'boolean')) {
        throw new RequestError(422);
    }
    return {
        id: row.id,
        studentId: student.id,
        studentCode: student.code,
        mode: student.mode,
        moduleId: row.module_id,
        challengeId: row.challenge_id,
        challengeVersion: row.challenge_version,
        startedAt: new Date(row.started_at).toISOString(),
        completedAt: new Date(row.completed_at).toISOString(),
        responses: row.responses,
        syncStatus: 'synced',
    };
}

async function uploadAttempt(table, attempt, student, token, signal) {
    const row = {
        id: attempt.id,
        student_id: student.id,
        module_id: attempt.moduleId,
        challenge_id: attempt.challengeId,
        challenge_version: attempt.challengeVersion,
        started_at: attempt.startedAt,
        completed_at: attempt.completedAt,
        responses: attempt.responses,
    };
    const inserted = await request(table().upsert(row, { onConflict: 'id', ignoreDuplicates: true })
        .select(ATTEMPT_COLUMNS).maybeSingle(), token, signal);

    // A retried insert can return no row. Confirm the existing UUID under this account's RLS.
    const confirmed = inserted ?? await request(table().select(ATTEMPT_COLUMNS)
        .eq('student_id', student.id).eq('id', attempt.id).maybeSingle(), token, signal);
    if (confirmed?.id !== attempt.id) throw new RequestError(409);
    return localAttempt(confirmed, student);
}

async function fetchAttempts(table, student, token, signal) {
    const attempts = [];
    let cursor;
    for (;;) {
        const page = table().select(ATTEMPT_COLUMNS).eq('student_id', student.id).order('id').limit(PAGE_SIZE);
        if (cursor) page.gt('id', cursor);
        const rows = await request(page, token, signal);
        if (!Array.isArray(rows)) throw new RequestError(422);
        if (!rows.length) return attempts;
        attempts.push(...rows.map(row => localAttempt(row, student)));
        const nextCursor = rows.at(-1).id;
        if (cursor === nextCursor) throw new RequestError(422);
        cursor = nextCursor;
    }
}

export async function syncAttempts({ client, db, student, signal, online }) {
    const local = await getAttempts(db, student);
    signal.throwIfAborted();
    if (!online) return { attempts: local, status: 'offline', retry: false };

    const { data, error } = await client.auth.getSession();
    signal.throwIfAborted();
    const session = data?.session;
    if (error || session?.user?.id !== student.id || !session.access_token) {
        return { attempts: local, status: 'error', retry: error?.name === 'AuthRetryableFetchError' };
    }
    // Bind queries to the verified account's token even if another tab changes the SDK session.
    const token = session.access_token;
    const table = () => client.schema('public').from('attempts');
    let readFailed = false;
    let retry = false;
    for (const attempt of local) {
        if (attempt.syncStatus === 'synced') continue;
        try {
            const confirmed = await uploadAttempt(table, attempt, student, token, signal);
            await cacheRemoteAttempts(db, [confirmed]);
        } catch (error) {
            signal.throwIfAborted();
            if (!(error instanceof RequestError)) throw error;
            await markAttemptSyncError(db, attempt.id);
            retry = error.retryable;
            if (retry || error.status === 401) break;
        }
    }

    if (!retry) {
        try {
            await cacheRemoteAttempts(db, await fetchAttempts(table, student, token, signal));
        } catch (error) {
            signal.throwIfAborted();
            if (!(error instanceof RequestError)) throw error;
            readFailed = true;
            retry = error.retryable;
        }
    }

    const consolidated = await getAttempts(db, student);
    const failed = readFailed || retry || consolidated.some(attempt => attempt.syncStatus === 'error');
    const waiting = consolidated.some(attempt => attempt.syncStatus === 'pending');
    return { attempts: consolidated, status: failed ? 'error' : waiting ? 'pending' : 'synced', retry };
}

export function createAttemptSync({ client, db, student, onUpdate }) {
    const controller = new AbortController();
    const { signal } = controller;
    let running = false;
    let queued = false;
    let timer;
    let delay = 2000;

    async function refresh() {
        if (signal.aborted) return;
        clearTimeout(timer);
        if (running) {
            queued = true;
            return;
        }
        running = true;
        let retry = false;
        try {
            const online = navigator.onLine !== false;
            if (online) onUpdate({ status: 'syncing' });
            const result = await syncAttempts({ client, db, student, signal, online });
            if (!signal.aborted) {
                retry = result.retry;
                onUpdate(result);
            }
        } catch {
            if (!signal.aborted) onUpdate({ status: 'error' });
        } finally {
            running = false;
            if (!signal.aborted && queued) {
                queued = false;
                void refresh();
            } else if (!signal.aborted && retry && navigator.onLine !== false) {
                timer = setTimeout(refresh, delay);
                delay = Math.min(delay * 2, 60000);
            } else {
                delay = 2000;
            }
        }
    }

    function stop() {
        controller.abort();
        clearTimeout(timer);
    }

    return { refresh, stop };
}
