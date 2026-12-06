import { identify } from './session.js';
import { supabase } from './supabase-client.js';

const DEMO_EMAIL = 'demo01@sigma.example';

export class AccessError extends Error {}

function readCredentials(value) {
    const separator = value.indexOf(':');
    const student = separator > 0 ? identify(value.slice(0, separator)) : null;
    const password = value.slice(separator + 1);
    if (!student || !password) {
        throw new AccessError('Usa el formato DEMO-01:CONTRASEÑA con tu contraseña de demostración.');
    }
    return { student, password };
}

function loginError(error) {
    if (error.status === 429) {
        return new AccessError('Demasiados intentos. Espera un momento y vuelve a intentar.');
    }
    if (error.name === 'AuthRetryableFetchError' || error.status >= 500) {
        return new AccessError('No se pudo conectar con el servicio de acceso. Intenta de nuevo.');
    }
    if (error.code === 'invalid_credentials') {
        return new AccessError('El código o la contraseña son incorrectos.');
    }
    return new AccessError('No se pudo iniciar sesión con estas credenciales.');
}

async function verifyProfile(user, student) {
    if (!user?.id || user.email?.toLowerCase() !== DEMO_EMAIL) {
        throw new AccessError('Esta cuenta no está habilitada para la demostración.');
    }

    const { data, error } = await supabase.schema('public').from('students')
        .select('id, code, mode, active')
        .eq('id', user.id)
        .abortSignal(AbortSignal.timeout(10000))
        .maybeSingle();

    if (error) {
        throw new AccessError('No se pudo verificar el perfil de estudiante. Intenta de nuevo.');
    }
    if (data?.id !== user.id || data.code !== student.code || data.mode !== student.mode || data.active !== true) {
        throw new AccessError('El perfil de estudiante no está activo o no está habilitado para la demostración.');
    }
    return { ...student, id: user.id };
}

async function authorize(user, student) {
    try {
        return await verifyProfile(user, student);
    } catch (error) {
        await signOut().catch(() => {});
        throw error;
    }
}

export async function signIn(value) {
    const { student, password } = readCredentials(value);
    const { data, error } = await supabase.auth.signInWithPassword({ email: DEMO_EMAIL, password });
    if (error) throw loginError(error);
    if (!data.session) throw new AccessError('No se pudo iniciar una sesión de demostración.');
    return authorize(data.user, student);
}

export async function restoreSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new AccessError('No se pudo recuperar la sesión. Vuelve a ingresar.');
    if (!data.session) return null;

    const result = await supabase.auth.getUser();
    if (result.error) {
        await signOut().catch(() => {});
        throw new AccessError('No se pudo validar la sesión. Vuelve a ingresar.');
    }
    return authorize(result.data.user, identify('DEMO-01'));
}

export async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw new AccessError('No se pudo confirmar el cierre de sesión con Supabase.');
}

export function onSessionChange(callback) {
    return supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') callback(null);
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') callback(session?.user?.id ?? null);
    });
}
