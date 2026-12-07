import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { emitKeypressEvents } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { evaluate, validateChallenge } from '../js/core/engine.js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../js/core/supabase-config.js';

const accounts = [
    { label: 'DEMO-01', email: 'demo01@sigma.example', readsGeneralProfile: true },
    { label: 'DEMO-02', email: 'demo02@sigma.example', readsGeneralProfile: false },
];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pageSize = 100;
const tests = { passed: 'aprobada', failed: 'fallida', inconclusive: 'no_concluyente' };

class CheckError extends Error {
    constructor(message, evidence = {}, stop = false) {
        super(message);
        this.evidence = evidence;
        this.stop = stop;
    }
}

function hiddenPassword(label) {
    const input = process.stdin;
    if (!input.isTTY) {
        throw new CheckError('Se necesita una terminal interactiva para introducir la contraseña sin eco.');
    }
    return new Promise((resolve, reject) => {
        let password = '';
        const previousRawMode = input.isRaw;
        function finish(error) {
            input.off('keypress', onKey);
            input.setRawMode(previousRawMode);
            input.pause();
            process.stderr.write('\n');
            if (error) reject(error);
            else resolve(password);
            password = '';
        }
        function onKey(text, key = {}) {
            if (key.ctrl && ['c', 'd'].includes(key.name)) {
                finish(new CheckError('Entrada cancelada.'));
            } else if (['return', 'enter'].includes(key.name)) {
                finish(password.length ? null : new CheckError('La contraseña está vacía.'));
            } else if (key.name === 'backspace') {
                password = Array.from(password).slice(0, -1).join('');
            } else if (!key.ctrl && !key.meta && text && !/[\u0000-\u001f\u007f]/u.test(text)) {
                password += text;
            }
        }
        emitKeypressEvents(input);
        input.setRawMode(true);
        input.on('keypress', onKey);
        process.stderr.write(`Contraseña de ${label} (sin eco): `);
        input.resume();
    });
}

function createClient(fetchImpl) {
    const base = new URL(SUPABASE_URL);
    if (base.protocol !== 'https:' || !/^sb_publishable_[\w-]+$/.test(SUPABASE_PUBLISHABLE_KEY)) {
        throw new CheckError('La configuración debe usar HTTPS y una clave publicable de Supabase.');
    }

    return async (path, { token, method = 'GET', query = {}, schema = 'public', payload, persistSeed = false } = {}) => {
        const url = new URL(path, base);
        url.search = new URLSearchParams(query);
        const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (payload) headers['Content-Type'] = 'application/json';
        if (schema !== 'public') headers['Content-Profile'] = schema;
        if (method !== 'GET' && path.startsWith('/rest/')) {
            headers.Prefer = persistSeed
                ? 'return=minimal,resolution=ignore-duplicates,tx=commit'
                : 'return=minimal,tx=rollback';
        }

        const signal = AbortSignal.timeout(12000);
        try {
            const response = await fetchImpl(url, {
                method, headers, redirect: 'error', signal,
                body: payload ? JSON.stringify(payload) : undefined,
            });
            const text = await response.text();
            let body = null;
            try { body = text ? JSON.parse(text) : null; } catch { /* An invalid body is not authorization evidence. */ }
            const rawCode = response.ok ? null : body?.error_code ?? body?.code;
            const code = typeof rawCode === 'string' &&
                (/^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(rawCode) || ['invalid_credentials', 'email_not_confirmed', 'user_banned'].includes(rawCode))
                ? rawCode : null;
            return {
                ok: response.ok, status: response.status, body, code,
                rls: code === '42501' && /violates row.level security policy/i.test(body?.message ?? ''),
                rolledBack: (response.headers.get('Preference-Applied') ?? '').split(',').some(value => value.trim() === 'tx=rollback'),
            };
        } catch {
            return { transport: signal.aborted ? 'tiempo_de_espera' : 'red_o_respuesta_interrumpida' };
        }
    };
}

function evidence(response) {
    if (response.transport) return { categoria: response.transport };
    return {
        http: response.status,
        codigo: response.code,
        categoria: response.code === '42501' ? 'privilegios_postgresql'
            : response.code === 'PGRST106' ? 'esquema_no_expuesto'
            : response.status === 401 || ['invalid_credentials', 'email_not_confirmed', 'user_banned'].includes(response.code) ? 'autenticacion'
            : /^2[23]/.test(response.code ?? '') ? 'validacion_o_integridad'
            : response.status >= 500 ? 'servidor'
            : response.ok ? 'respuesta_exitosa' : 'error_api',
    };
}

function getRows(response) {
    if (!response.ok || !Array.isArray(response.body)) {
        throw new CheckError('La consulta no devolvió una lista verificable.', evidence(response));
    }
    return response.body;
}

function denied(response, { anonymous = false, privateSchema = false, requireRls = false } = {}) {
    if (privateSchema && response.status === 406 && response.code === 'PGRST106') {
        return { ...evidence(response), observacion: 'La Data API no expone el esquema a este cliente.' };
    }
    const privilegeDenied = response.code === '42501' && (response.status === 403 || (anonymous && response.status === 401));
    if (privilegeDenied && (!requireRls || response.rls)) {
        return { ...evidence(response), categoria: response.rls ? 'rls' : 'privilegios_postgresql' };
    }
    throw new CheckError('La respuesta no acredita la denegación esperada.', evidence(response));
}

function filterBy(column, value) {
    return { [column]: `eq.${value}` };
}

async function listOwnAttempts(client, actor) {
    const ids = new Set();
    let after;
    for (let page = 0; page < 100; page++) {
        const result = await client('/rest/v1/attempts', { token: actor.token, query: {
            select: 'id,student_id', order: 'id.asc', limit: pageSize, ...(after ? { id: `gt.${after}` } : {}),
        } });
        const rows = getRows(result);
        if (!rows.length) return ids;
        for (const row of rows) {
            if (!uuid.test(row?.id ?? '') || row.student_id !== actor.id || ids.has(row.id)) {
                throw new CheckError('La lectura sin filtro devolvió una fila ajena o un identificador inconsistente.');
            }
            ids.add(row.id);
            after = row.id;
        }
    }
    throw new CheckError('Se alcanzó el límite de páginas sin verificar todos los intentos.');
}

async function makeSyntheticAttempt(id, studentId) {
    const challenges = JSON.parse(await readFile(new URL('../data/challenges.json', import.meta.url), 'utf8'));
    const challenge = validateChallenge(challenges.find(item => item.mode === 'demo'));
    const responses = challenge.questions.map(question => {
        const input = question.type === 'choice' ? question.options.find(option => option.id !== question.answer).id
            : question.answer + (question.tolerance ?? 0) + 1;
        const result = evaluate(question, input);
        if (!result.valid || result.correct) throw new CheckError('No se pudo construir un intento demo válido sin aciertos.');
        return { questionId: question.id, competency: question.competency, responseMs: 1000,
            value: result.value, correct: result.correct };
    });
    const completed = Date.now();
    return {
        id, student_id: studentId,
        module_id: challenge.moduleId, challenge_id: challenge.id, challenge_version: challenge.version,
        started_at: new Date(completed - 10000).toISOString(), completed_at: new Date(completed).toISOString(),
        responses,
    };
}

function seedAttemptId(accountId) {
    // Stable per account and independent of the bank version, clock and process.
    const bytes = createHash('sha256').update(`SIGMA:paso-55:seed-demo:${accountId.toLowerCase()}`).digest();
    bytes[6] = (bytes[6] & 0x0f) | 0x80; // Application-defined UUID v8.
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.subarray(0, 16).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function ensureDemoAttempt(client, actor) {
    if (actor?.label !== 'DEMO-02' || actor.email !== 'demo02@sigma.example' || actor.academicMode !== 'demo') {
        throw new CheckError('La inserción de prueba requiere una sesión académica demo activa de DEMO-02.');
    }

    const id = seedAttemptId(actor.id);
    async function findOwnedAttempt() {
        const response = await client('/rest/v1/attempts', { token: actor.token,
            query: { select: 'id,student_id', ...filterBy('id', id) } });
        if (!response.ok || !Array.isArray(response.body)) {
            throw new CheckError('No se pudo confirmar el intento demo por su UUID.', { ...evidence(response), intento_uuid: id });
        }
        const rows = response.body;
        if (rows.length > 1 || (rows.length && (rows[0]?.id !== id || rows[0].student_id !== actor.id))) {
            throw new CheckError('El UUID de prueba no corresponde a un único intento propio de DEMO-02.', { intento_uuid: id });
        }
        return rows.length === 1;
    }

    let result = 'reutilizado';
    if (!await findOwnedAttempt()) {
        const payload = await makeSyntheticAttempt(id, actor.id);
        const response = await client('/rest/v1/attempts', {
            method: 'POST', token: actor.token, query: { on_conflict: 'id' }, payload, persistSeed: true,
        });
        const uncertain = response.transport || response.status >= 500;
        if ((!response.ok && !uncertain) || !await findOwnedAttempt()) {
            throw new CheckError('La escritura no dejó un intento propio verificable. Una nueva ejecución usará el mismo UUID.',
                { ...evidence(response), intento_uuid: id });
        }
        result = uncertain ? 'confirmado_tras_respuesta_incierta' : 'confirmado_tras_insercion_idempotente';
    }

    actor.seedId = id;
    return { intento_uuid: id, resultado: result };
}

export async function runIsolationChecks({ fetchImpl = fetch, getPassword = hiddenPassword, onCandidate = () => {}, seedDemo = false } = {}) {
    const results = [];
    let stopped = false;
    async function check(name, action, critical = false) {
        if (stopped) return;
        try {
            const detail = await action();
            results.push({ prueba: name, estado: tests.passed, ...detail });
        } catch (error) {
            const known = error instanceof CheckError;
            results.push({ prueba: name, estado: tests.failed,
                detalle: known ? error.message : 'Error interno sin detalles sensibles.',
                ...(known ? error.evidence : {}),
            });
            stopped = critical || !known || error.stop;
        }
    }

    const actors = [];
    let client;
    await check('Configuración del cliente público', () => { client = createClient(fetchImpl); }, true);
    for (const account of accounts) {
        await check(`${account.label}: autenticación independiente`, async () => {
            let password = await getPassword(account.label);
            let result;
            try {
                result = await client('/auth/v1/token', { method: 'POST', query: { grant_type: 'password' },
                    payload: { email: account.email, password } });
            } finally {
                password = undefined;
            }
            const { user, access_token: token } = result.body ?? {};
            if (!result.ok || user?.email?.toLowerCase() !== account.email || !uuid.test(user?.id ?? '') ||
                typeof token !== 'string' || !token || actors.some(actor => actor.id === user.id || actor.token === token)) {
                throw new CheckError('No se confirmó una sesión distinta para la cuenta demo esperada.', evidence(result));
            }
            actors.push({ ...account, id: user.id, token });
        }, true);
    }
    if (stopped) return { detenido: stopped, resultados: results };

    for (const actor of actors) {
        await check(`${actor.label}: perfil académico propio`, async () => {
            const rows = getRows(await client('/rest/v1/students', { token: actor.token,
                query: { select: 'id,code,mode,active', ...filterBy('id', actor.id) } }));
            if (rows.length !== 1 || rows[0]?.id !== actor.id || rows[0].code !== actor.label ||
                rows[0].mode !== 'demo' || rows[0].active !== true) {
                throw new CheckError('El perfil académico no acredita una cuenta de demostración activa.');
            }
            actor.academicMode = rows[0].mode;
        }, true);
    }
    if (stopped) return { detenido: stopped, resultados: results };

    if (seedDemo) {
        await check('DEMO-02: intento demo idempotente para verificar el aislamiento',
            () => ensureDemoAttempt(client, actors.find(actor => actor.label === 'DEMO-02')), true);
    }

    for (const [index, actor] of actors.entries()) {
        const other = actors[1 - index];
        await check(`${actor.label}: perfil académico ajeno oculto`, async () => {
            const rows = getRows(await client('/rest/v1/students', { token: actor.token,
                query: { select: 'id', ...filterBy('id', other.id) } }));
            if (rows.length) throw new CheckError('La consulta devolvió un perfil académico ajeno.');
        });
        await check(`${actor.label}: intentos visibles propios`, async () => {
            actor.attemptIds = await listOwnAttempts(client, actor);
            return { filas_propias: actor.attemptIds.size };
        });
        await check(`${actor.label}: lectura de perfil general según el rol esperado`, async () => {
            const rows = getRows(await client('/rest/v1/profiles', { token: actor.token,
                query: { select: 'id,status', ...filterBy('id', actor.id) } }));
            if (actor.readsGeneralProfile ? rows.length !== 1 || rows[0]?.id !== actor.id || rows[0].status !== 'active' : rows.length) {
                throw new CheckError('La visibilidad del perfil general difiere de la precondición informada.');
            }
        });
    }

    for (const [index, actor] of actors.entries()) {
        const other = actors[1 - index];
        await check(`${actor.label}: intentos ajenos ocultos`, async () => {
            const rows = getRows(await client('/rest/v1/attempts', { token: actor.token,
                query: { select: 'id', ...filterBy('student_id', other.id), limit: 1 } }));
            if (rows.length) throw new CheckError('La consulta devolvió intentos ajenos.');
            const knownId = other.seedId ?? other.attemptIds?.values().next().value;
            if (!knownId || !other.attemptIds?.has(knownId)) {
                return { estado: tests.inconclusive, detalle: 'La otra sesión no confirmó un intento existente.' };
            }
            const byId = getRows(await client('/rest/v1/attempts', { token: actor.token,
                query: { select: 'id', ...filterBy('id', knownId) } }));
            if (byId.length) throw new CheckError('El intento ajeno confirmado fue visible por UUID.');
        });

        // The contradictory predicate cannot select an original, even if mutation grants regress.
        const probeId = randomUUID();
        for (const method of ['PATCH', 'DELETE']) {
            await check(`${actor.label}: ${method} ordinario de intentos denegado`, async () => {
                const response = await client('/rest/v1/attempts', {
                    method, token: actor.token, query: { and: `(id.eq.${probeId},id.neq.${probeId})` },
                    payload: method === 'PATCH' ? { responses: [] } : undefined,
                });
                if (response.ok) return { estado: tests.inconclusive, ...evidence(response),
                    detalle: 'La API aceptó la operación sin filas objetivo; el bloqueo ordinario no quedó acreditado.' };
                return denied(response);
            });
        }

        // Required NULL keys guarantee these requests cannot grant privileges even with incorrect ACLs.
        const assignmentId = randomUUID();
        for (const [table, payload] of [
            ['account_roles', { id: assignmentId, account_id: actor.id, role_id: null, scope: 'own', assigned_by: actor.id }],
            ['role_permissions', { role_id: null, permission_id: null }],
        ]) {
            await check(`${actor.label}: escritura directa en ${table} denegada`, async () => {
                const response = await client(`/rest/v1/${table}`, { method: 'POST', schema: 'sigma_authz', token: actor.token, payload });
                if (response.ok) {
                    throw new CheckError('La escritura de catálogo con claves obligatorias nulas fue aceptada. Revisión manual requerida.', {
                        ...evidence(response), tabla: table, asignacion_uuid: payload.id ?? null,
                        rollback_confirmado_por_api: response.rolledBack,
                    }, true);
                }
                return denied(response, { privateSchema: true });
            });
        }
    }

    for (const table of ['students', 'attempts', 'learning_sessions', 'profiles']) {
        await check(`Anon: lectura de ${table} denegada`, async () => {
            const response = await client(`/rest/v1/${table}`, { query: { select: 'id', limit: 1 } });
            if (response.ok && Array.isArray(response.body) && !response.body.length) {
                return { ...evidence(response), estado: tests.inconclusive,
                    detalle: 'La consulta anónima devolvió cero filas, pero no acreditó un rechazo de permisos.' };
            }
            return denied(response, { anonymous: true });
        });
    }

    for (const [index, actor] of actors.entries()) {
        const other = actors[1 - index];
        await check(`${actor.label}: inserción cruzada rechazada por RLS`, async () => {
            const attemptId = randomUUID();
            const payload = await makeSyntheticAttempt(attemptId, other.id);
            onCandidate(attemptId);
            const response = await client('/rest/v1/attempts', { method: 'POST', token: actor.token, payload });
            if (response.ok || response.transport || response.status >= 500) {
                throw new CheckError('Inserción cruzada aceptada o de resultado incierto. Revisar el UUID manualmente.', {
                    ...evidence(response), intento_uuid: attemptId,
                    resultado: response.ok ? 'aceptada_por_api' : 'incierto',
                    rollback_confirmado_por_api: response.rolledBack === true,
                }, true);
            }
            return denied(response, { requireRls: true });
        });
    }

    return { detenido: stopped, resultados: results };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--seed-demo')) {
        process.stderr.write('Uso: node scripts/check-supabase-account-isolation.mjs [--seed-demo]\n');
        process.exitCode = 2;
    } else {
        const report = await runIsolationChecks({ seedDemo: args.length === 1,
            onCandidate: id => process.stderr.write(`UUID de la inserción de prueba: ${id}\n`) });
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        process.exitCode = report.resultados.every(result => result.estado === tests.passed) ? 0 : 1;
    }
}
