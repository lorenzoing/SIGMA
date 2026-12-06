import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/core/supabase-config.js';

const cdnUrl = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
const clientStub = `data:text/javascript,${encodeURIComponent(`
    let calls = 0;
    export function createClient(url, key, options) {
        return { url, key, options, calls: ++calls };
    }
`)}`;
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        return nextResolve(specifier === cdnUrl ? clientStub : specifier, context);
    },
});

const { supabase, checkSupabaseConnection } = await import('../js/core/supabase-client.js');
const secondImport = await import('../js/core/supabase-client.js');
hooks.deregister();

test('Exporta una única instancia con persistencia y renovación de sesión', () => {
    assert.equal(secondImport.supabase, supabase);
    assert.deepEqual(supabase, {
        url: SUPABASE_URL,
        key: SUPABASE_PUBLISHABLE_KEY,
        options: {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        },
        calls: 1,
    });
});

test('Comprueba el endpoint de salud con la clave pública y registra un HTTP exitoso', async (t) => {
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null));

    assert.deepEqual(await checkSupabaseConnection(), { ok: true, status: 200, error: null });
    assert.equal(fetchMock.mock.callCount(), 1);
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url.href, `${SUPABASE_URL}/auth/v1/health`);
    assert.equal(options.method, 'GET');
    assert.deepEqual(options.headers, { apikey: SUPABASE_PUBLISHABLE_KEY });
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
});

for (const status of [401, 503]) {
    test(`Conserva el estado HTTP ${status} cuando falla la comprobación`, async (t) => {
        t.mock.method(globalThis, 'fetch', async () => new Response(null, { status }));

        assert.deepEqual(await checkSupabaseConnection(), {
            ok: false,
            status,
            error: `Supabase Auth respondió con HTTP ${status}.`,
        });
    });
}

test('Devuelve un error de conexión si fetch rechaza la solicitud', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => {
        throw new TypeError('Failed to fetch');
    });

    assert.deepEqual(await checkSupabaseConnection(), {
        ok: false,
        status: null,
        error: 'No se pudo conectar con Supabase Auth.',
    });
});

test('Distingue el tiempo de espera agotado', async (t) => {
    const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
    t.mock.method(globalThis, 'fetch', async (url, { signal }) => signal.throwIfAborted());

    assert.deepEqual(await checkSupabaseConnection(), {
        ok: false,
        status: null,
        error: 'La comprobación de Supabase Auth superó el tiempo de espera.',
    });
    assert.deepEqual(timeout.mock.calls[0].arguments, [5000]);
});
