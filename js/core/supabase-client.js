import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
    },
});

export async function checkSupabaseConnection() {
    const signal = AbortSignal.timeout(5000);

    try {
        const response = await fetch(new URL('/auth/v1/health', SUPABASE_URL), {
            method: 'GET',
            headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
            cache: 'no-store',
            redirect: 'error',
            signal,
        });

        return {
            ok: response.ok,
            status: response.status,
            error: response.ok ? null : `Supabase Auth respondió con HTTP ${response.status}.`,
        };
    } catch {
        return {
            ok: false,
            status: null,
            error: signal.aborted
                ? 'La comprobación de Supabase Auth superó el tiempo de espera.'
                : 'No se pudo conectar con Supabase Auth.',
        };
    }
}
