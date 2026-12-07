import { AccessError, signOut, onSessionChange } from './auth.js';
import { supabase } from './supabase-client.js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './supabase-config.js';

export { AccessError, signOut, onSessionChange };

export function hasPermission(identity, code, scope = 'global') {
    return identity?.permissions.some(permission => permission.code === code && permission.scope === scope) ?? false;
}

export async function invokeAuthFunction(name, payload, token) {
    const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
        response = await fetch(new URL(`/functions/v1/${name}`, SUPABASE_URL), {
            method: 'POST', headers, body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(20000),
        });
    } catch { throw new AccessError('No se confirmó la operación. Verifica la conexión y vuelve a intentar.'); }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
        const error = new AccessError(data?.error || 'El servicio no pudo confirmar la operación.');
        error.requestId = data?.request_id;
        throw error;
    }
    return data;
}

async function loadIdentity(user, expectedCode) {
    const { data, error } = await supabase.rpc('sigma_session');
    if (error) throw new AccessError('No se pudieron comprobar los permisos de la sesión.');
    if (!data || data.id !== user?.id || (expectedCode && data.code?.toUpperCase() !== expectedCode) ||
        !Array.isArray(data.permissions) || !Array.isArray(data.roles)) {
        const failure = new AccessError('El perfil general no está habilitado.');
        failure.inactiveProfile = true;
        throw failure;
    }
    return data;
}

function credentialsFrom(userCode, password) {
    const code = userCode.trim().toUpperCase();
    if (!code || !password || code.length > 128 || password.length > 1024) {
        throw new AccessError('Ingresa tu código de usuario y tu contraseña.');
    }
    return { code, password };
}

export async function changeTemporaryPassword(code, password, newPassword, expectedCode) {
    const credentials = credentialsFrom(code, password);
    if (credentials.code !== expectedCode.toUpperCase()) throw new AccessError('Introduce el código de la cuenta abierta.');
    await invokeAuthFunction('sigma-sign-in', { ...credentials, new_password: newPassword });
}

export async function signIn(code, password) {
    const credentials = credentialsFrom(code, password);
    const tokens = await invokeAuthFunction('sigma-sign-in', credentials);
    const { data, error } = await supabase.auth.setSession({
        access_token: tokens.access_token, refresh_token: tokens.refresh_token,
    });
    if (error || !data.user) throw new AccessError('No se pudo iniciar la sesión.');
    try { return await loadIdentity(data.user, credentials.code); }
    catch (failure) { await signOut().catch(() => {}); throw failure; }
}

export async function restoreSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new AccessError('No se pudo recuperar la sesión.');
    if (!data.session) return null;
    const verified = await supabase.auth.getUser();
    if (verified.error) throw new AccessError('No se pudo validar la sesión.');
    return loadIdentity(verified.data.user);
}

export async function adminAction(action, payload = {}) {
    const { data, error } = await supabase.rpc('sigma_admin', { p_action: action, p_data: payload });
    if (error) {
        const message = error.code === '42501' ? 'Se requiere MFA y permiso vigente para esta operación.'
            : error.code === '23514' ? 'La operación viola una condición de seguridad o integridad.'
            : error.code === '23505' ? 'El código o la asignación ya existe.' : 'La operación no pudo completarse. Verifica los datos.';
        throw new AccessError(message);
    }
    return data;
}

export async function adminAuth(payload) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new AccessError('Inicia sesión para completar la operación.');
    return invokeAuthFunction('sigma-admin-auth', payload, data.session.access_token);
}
