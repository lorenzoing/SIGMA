const sessionColumns = 'id,student_id,module_id,autonomy_mode';
const eventColumns = 'id,kind,occurred_at,received_at,payload';

export async function createAcademicRequest(client, student, signal) {
    const { data, error } = await client.auth.getSession();
    signal.throwIfAborted();
    const token = data?.session?.access_token;
    if (error || !token || data.session.user?.id !== student.id) throw new Error('Sesión no válida para sincronizar.');
    return async query => {
        signal.throwIfAborted();
        const { data, error } = await query.setHeader('Authorization', `Bearer ${token}`)
            .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(10000)])).retry(false);
        signal.throwIfAborted();
        if (error) throw new Error(error.message);
        return data;
    };
}

export async function learningSessionRemote(client, student, signal) {
    const request = await createAcademicRequest(client, student, signal);
    async function pages(build) {
        const result = [];
        let cursor;
        for (;;) {
            let query = build().order('id').limit(100);
            if (cursor) query = query.gt('id', cursor);
            const rows = await request(query);
            if (!rows.length) return result;
            result.push(...rows);
            const next = rows.at(-1).id;
            if (next === cursor) throw new Error('Página de sesiones repetida.');
            cursor = next;
        }
    }
    return {
        async push(session, event) {
            const id = await request(client.rpc('sigma_record_learning_event', {
                p_student: student.id, p_session: session.id, p_module: session.moduleId, p_mode: student.mode,
                p_event: event.id, p_kind: event.kind, p_at: event.occurredAt, p_payload: event.payload,
            }));
            if (id !== event.id) throw new Error('El servidor no confirmó el evento.');
        },
        async list() {
            const sessions = [];
            const rows = await pages(() => client.from('learning_sessions').select(sessionColumns)
                .eq('student_id', student.id).eq('autonomy_mode', student.mode));
            for (const row of rows) {
                if (row.student_id !== student.id || row.autonomy_mode !== student.mode || !row.module_id) {
                    throw new Error('Sesión remota inválida.');
                }
                const events = await pages(() => client.from('learning_session_events').select(eventColumns).eq('session_id', row.id));
                if (!events.some(event => event.kind === 'started')) throw new Error('Falta el inicio de la sesión remota.');
                events.sort((left, right) => left.received_at.localeCompare(right.received_at) || left.id.localeCompare(right.id));
                sessions.push({
                    id: row.id, studentId: row.student_id, mode: row.autonomy_mode, moduleId: row.module_id,
                    events: events.map(event => ({
                        id: event.id, kind: event.kind, occurredAt: new Date(event.occurred_at).toISOString(),
                        receivedAt: event.received_at, payload: event.payload, pending: false,
                    })),
                });
            }
            return sessions;
        },
    };
}
