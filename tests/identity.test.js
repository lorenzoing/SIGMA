import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { renderTotpQr } from '../js/ui/totp-qr.js';

const stubUrl = 'data:text/javascript,export const supabase = { auth: {} };';
const identityUrl = new URL('../js/core/identity.js', import.meta.url).href;
const authUrl = new URL('../js/core/auth.js', import.meta.url).href;
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        const isClient = [identityUrl, authUrl].includes(context.parentURL) && specifier === './supabase-client.js';
        return nextResolve(isClient ? stubUrl : specifier, context);
    },
});
const { AccessError, adminAction, adminReportPage, changeTemporaryPassword, hasPermission, hasAdministrativeSession, restoreSession, signIn } = await import(identityUrl);
hooks.deregister();
const { supabase } = await import(stubUrl);

const user = { id: randomUUID() };
const account = { id: user.id, code: 'STAFF-01', roles: ['Equipo'], aal: 'aal1',
    permissions: [{ code: 'profiles.read', scope: 'own' }] };

test('Accede con un código individual y conserva la contraseña en el cuerpo de la solicitud', async t => {
    const password = ` ${randomUUID()}:prueba `;
    const tokens = { access_token: randomUUID(), refresh_token: randomUUID() };
    const edge = t.mock.method(globalThis, 'fetch', async () => Response.json(tokens));
    supabase.auth.setSession = t.mock.fn(async () => ({ data: { user }, error: null }));
    supabase.rpc = t.mock.fn(async () => ({ data: account, error: null }));

    await assert.rejects(signIn('STAFF-01'), AccessError);
    assert.equal(edge.mock.callCount(), 0);
    assert.deepEqual(await signIn(' staff-01 ', password), account);
    const [[url, request]] = edge.mock.calls.map(call => call.arguments);
    assert.equal(url.pathname, '/functions/v1/sigma-sign-in');
    assert.equal(url.search, '');
    assert.deepEqual(JSON.parse(request.body), { code: 'STAFF-01', password });
    assert.deepEqual(supabase.auth.setSession.mock.calls[0].arguments, [tokens]);
    assert.deepEqual(supabase.rpc.mock.calls[0].arguments, ['sigma_session']);
});

test('Revalida la identidad remota al restaurar y rechaza perfiles inactivos o ajenos', async t => {
    supabase.auth.getSession = t.mock.fn(async () => ({ data: { session: { user } } }));
    supabase.auth.getUser = t.mock.fn(async () => ({ data: { user } }));
    for (const profile of [null, { ...account, id: randomUUID() }]) {
        supabase.rpc = t.mock.fn(async () => ({ data: profile }));
        await assert.rejects(restoreSession(), { inactiveProfile: true });
    }
    assert.equal(supabase.auth.getUser.mock.callCount(), 2);
    const verified = { ...account, aal: 'aal2' };
    supabase.rpc = t.mock.fn(async () => ({ data: verified }));
    assert.deepEqual(await restoreSession(), verified);
});

test('Mantiene el ámbito del permiso y presenta un rechazo de autorización del servidor', async t => {
    assert.equal(hasPermission(account, 'profiles.read', 'own'), true);
    assert.equal(hasPermission(account, 'profiles.read', 'global'), false);
    assert.equal(hasPermission(account, 'users.read'), false);
    supabase.rpc = t.mock.fn(async () => ({ error: { code: '42501', message: 'Internal' } }));
    await assert.rejects(adminAction('users.read'), { message: 'Se requiere una sesión administrativa autorizada y permiso vigente.' });
});

test('La política administrativa del servidor es independiente del AAL mostrado', () => {
    assert.equal(hasAdministrativeSession({ aal: 'aal1', admin_access: 'authorized' }), true);
    assert.equal(hasAdministrativeSession({ aal: 'aal2', admin_access: 'session_required' }), false);
    assert.equal(hasAdministrativeSession({ aal: 'aal2' }), false);
});

test('Fija cada página del reporte a la sesión de la cuenta que abrió el panel', async t => {
    const token = randomUUID();
    const query = {
        setHeader: t.mock.fn(() => query),
        abortSignal: t.mock.fn(() => query),
        retry: t.mock.fn(async () => ({ error: { code: '42501' }, status: 403 })),
    };
    supabase.auth.getSession = t.mock.fn(async () => ({ data: { session: { user, access_token: token } } }));
    supabase.rpc = t.mock.fn(() => query);
    await assert.rejects(adminReportPage(randomUUID(), {}), /La cuenta de la sesión cambió/);
    assert.equal(supabase.rpc.mock.callCount(), 0);
    await assert.rejects(adminReportPage(user.id, { p_mode: 'demo' }), /permiso vigente/);
    assert.deepEqual(query.setHeader.mock.calls[0].arguments, ['Authorization', `Bearer ${token}`]);
    assert.deepEqual(query.retry.mock.calls[0].arguments, [false]);
});

test('Envía el cambio de contraseña solo para la cuenta abierta y sin devolver una sesión operativa', async t => {
    const oldPassword = randomUUID();
    const newPassword = randomUUID();
    const edge = t.mock.method(globalThis, 'fetch', async () => Response.json({ changed: true }));
    await assert.rejects(changeTemporaryPassword('OTHER-01', oldPassword, newPassword, account.code), AccessError);
    assert.equal(edge.mock.callCount(), 0);
    await changeTemporaryPassword('staff-01', oldPassword, newPassword, account.code);
    const [url, request] = edge.mock.calls[0].arguments;
    assert.equal(url.search, '');
    assert.deepEqual(JSON.parse(request.body), { code: 'STAFF-01', password: oldPassword, new_password: newPassword });
});

test('Renderiza el QR TOTP en canvas sin solicitudes de red', t => {
    const fillRect = t.mock.fn();
    const canvas = { setAttribute() {}, getContext: () => ({ fillRect }) };
    const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Solicitud inesperada'));
    globalThis.document = { createElement: () => canvas };
    t.after(() => { delete globalThis.document; });
    assert.equal(renderTotpQr('otpauth://totp/SIGMA%3A%C3%81lgebra?secret=JBSWY3DPEHPK3PXP'), canvas);
    assert.ok(fillRect.mock.callCount() > 100);
    assert.equal(fetch.mock.callCount(), 0);
});
