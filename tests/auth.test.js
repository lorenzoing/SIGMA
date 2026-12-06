import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

const stubUrl = 'data:text/javascript,export const supabase = { auth: {} };';
const authUrl = new URL('../js/core/auth.js', import.meta.url).href;
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        const isClient = context.parentURL === authUrl && specifier === './supabase-client.js';
        return nextResolve(isClient ? stubUrl : specifier, context);
    },
});
const { AccessError, signIn, restoreSession, signOut, onSessionChange } = await import(authUrl);
hooks.deregister();
const { supabase } = await import(stubUrl);

const user = { id: randomUUID(), email: 'demo01@sigma.example' };
const activeProfile = { id: user.id, code: 'DEMO-01', mode: 'demo', active: true };
const expectedStudent = { id: user.id, code: 'DEMO-01', mode: 'demo' };
const password = ` ${randomUUID()}:${randomUUID()} `;

function mockClient(t, { profile = activeProfile, profileError = null } = {}) {
    const query = {
        select: t.mock.fn(() => query),
        eq: t.mock.fn(() => query),
        abortSignal: t.mock.fn(() => query),
        maybeSingle: t.mock.fn(async () => ({ data: profile, error: profileError })),
    };
    const from = t.mock.fn(() => query);
    supabase.schema = t.mock.fn(() => ({ from }));
    supabase.auth = {
        signInWithPassword: t.mock.fn(async () => ({ data: { user, session: {} }, error: null })),
        getSession: t.mock.fn(async () => ({ data: { session: { user } }, error: null })),
        getUser: t.mock.fn(async () => ({ data: { user }, error: null })),
        signOut: t.mock.fn(async () => ({ error: null })),
    };
    return { ...query, from };
}

test('Rechaza el código solo, la contraseña vacía y códigos ajenos antes de contactar al servicio', async t => {
    mockClient(t);
    for (const credentials of ['DEMO-01', 'DEMO-01:', `PILOTO-01:${password}`]) {
        await assert.rejects(signIn(credentials), AccessError);
    }
    assert.equal(supabase.auth.signInWithPassword.mock.callCount(), 0);
    assert.equal(supabase.schema.mock.callCount(), 0);
});

test('Envía el correo de demostración y conserva cada carácter de la contraseña', async t => {
    const query = mockClient(t);
    assert.deepEqual(await signIn(` demo-01 :${password}`), expectedStudent);
    assert.deepEqual(supabase.auth.signInWithPassword.mock.calls[0].arguments, [{ email: user.email, password }]);
    assert.deepEqual(supabase.schema.mock.calls[0].arguments, ['public']);
    assert.deepEqual(query.from.mock.calls[0].arguments, ['students']);
    assert.deepEqual(query.select.mock.calls[0].arguments, ['id, code, mode, active']);
    assert.equal(query.eq.mock.callCount(), 1);
    assert.deepEqual(query.eq.mock.calls[0].arguments, ['id', user.id]);
});

test('Gestiona credenciales rechazadas sin consultar el perfil', async t => {
    mockClient(t);
    supabase.auth.signInWithPassword.mock.mockImplementation(async () => ({ error: { code: 'invalid_credentials' } }));
    await assert.rejects(signIn(`DEMO-01:${password}`), /contraseña son incorrectos/);
    assert.equal(supabase.schema.mock.callCount(), 0);
});

for (const [label, profile] of [
    ['ausente', null],
    ['inactivo', { ...activeProfile, active: false }],
    ['ajeno', { ...activeProfile, id: randomUUID() }],
    ['con código ajeno', { ...activeProfile, code: 'DEMO-02' }],
    ['con modo ajeno', { ...activeProfile, mode: 'pilot' }],
]) {
    test(`No da acceso con un perfil ${label} y cierra la sesión`, async t => {
        mockClient(t, { profile });
        await assert.rejects(signIn(`DEMO-01:${password}`), /perfil de estudiante/);
        assert.deepEqual(supabase.auth.signOut.mock.calls[0].arguments, [{ scope: 'local' }]);
    });
}

test('Cierra la sesión si falla la consulta del perfil', async t => {
    mockClient(t, { profileError: { code: '42501' } });
    await assert.rejects(signIn(`DEMO-01:${password}`), /No se pudo verificar el perfil/);
    assert.equal(supabase.auth.signOut.mock.callCount(), 1);
});

test('Recupera la sesión verificando la identidad remota y el perfil activo', async t => {
    const query = mockClient(t);
    const untrusted = { ...user, id: randomUUID() };
    supabase.auth.getSession.mock.mockImplementation(async () => ({ data: { session: { user: untrusted } }, error: null }));
    assert.deepEqual(await restoreSession(), expectedStudent);
    assert.equal(supabase.auth.getUser.mock.callCount(), 1);
    assert.deepEqual(query.eq.mock.calls[0].arguments, ['id', user.id]);
});

test('Una sesión vacía mantiene el formulario de acceso', async t => {
    mockClient(t);
    supabase.auth.getSession.mock.mockImplementation(async () => ({ data: { session: null }, error: null }));
    assert.equal(await restoreSession(), null);
    assert.equal(supabase.auth.getUser.mock.callCount(), 0);
    assert.equal(supabase.schema.mock.callCount(), 0);
});

test('La recuperación rechaza una sesión que Auth ya no valida', async t => {
    mockClient(t);
    supabase.auth.getUser.mock.mockImplementation(async () => ({ error: { code: 'session_not_found' } }));
    await assert.rejects(restoreSession(), /No se pudo validar la sesión/);
    assert.equal(supabase.schema.mock.callCount(), 0);
    assert.equal(supabase.auth.signOut.mock.callCount(), 1);
});

test('Detecta el cierre de sesión y conserva el alcance local', async t => {
    mockClient(t);
    const notify = t.mock.fn();
    supabase.auth.onAuthStateChange = t.mock.fn();
    onSessionChange(notify);
    const [callback] = supabase.auth.onAuthStateChange.mock.calls[0].arguments;
    callback('TOKEN_REFRESHED', { user });
    callback('SIGNED_OUT', null);
    assert.deepEqual(notify.mock.calls.map(call => call.arguments), [[user.id], [null]]);
    await signOut();
    assert.deepEqual(supabase.auth.signOut.mock.calls[0].arguments, [{ scope: 'local' }]);
});
