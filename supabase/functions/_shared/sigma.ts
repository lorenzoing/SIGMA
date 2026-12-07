import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function clients(token?: string) {
    const url = Deno.env.get('SUPABASE_URL');
    const publicKey = Deno.env.get('SIGMA_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publicKey || !serviceKey) throw new Error('Missing Supabase environment');
    const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
    const limitedFetch: typeof fetch = (input, init) => fetch(input, {
        ...init, signal: AbortSignal.any([AbortSignal.timeout(15000), ...(init?.signal ? [init.signal] : [])]),
    });
    return {
        browser: createClient(url, publicKey, { auth, global: { fetch: limitedFetch,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined } }),
        service: createClient(url, serviceKey, { auth, global: { fetch: limitedFetch } }),
    };
}

type Reply = (status: number, body: Record<string, unknown>) => Response;

export function serve(handler: (req: Request, body: Record<string, unknown>, reply: Reply) => Promise<Response>) {
    Deno.serve(async req => {
        const origin = req.headers.get('origin');
        const allowed = (Deno.env.get('SIGMA_ALLOWED_ORIGINS') ?? '').split(',').map(value => value.trim());
        const headers = new Headers({
            'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin',
            'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
        });
        if (origin && allowed.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
        const reply: Reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
        if (origin && !allowed.includes(origin)) return reply(403, { error: 'Origen no permitido.' });
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
        if (req.method !== 'POST') return reply(405, { error: 'Método no permitido.' });
        try {
            const raw = await req.text();
            if (raw.length > 4096) return reply(413, { error: 'Solicitud demasiado grande.' });
            let body: unknown;
            try { body = JSON.parse(raw); } catch { return reply(400, { error: 'Solicitud inválida.' }); }
            if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: 'Solicitud inválida.' });
            return await handler(req, body as Record<string, unknown>, reply);
        } catch {
            return reply(500, { error: 'La operación no pudo confirmarse.' });
        }
    });
}
