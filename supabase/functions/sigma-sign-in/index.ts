import { clients, serve, uuidPattern } from '../_shared/sigma.ts';

serve(async (_req, body, reply) => {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const nextPassword = body.new_password;
    if (!code || code.length > 128 || !password || password.length > 1024) {
        return reply(400, { error: 'Código o contraseña inválidos.' });
    }
    const { browser, service } = clients();
    const { data: email, error: lookupError } = await service.rpc('sigma_login_email', { p_code: code });
    if (lookupError) return reply(503, { error: 'El acceso no está disponible.' });
    // Unknown codes also go through Auth's password endpoint and its rate limits.
    const { data, error } = await browser.auth.signInWithPassword({ email: email ?? 'unknown@sigma.invalid', password });
    if (error?.status === 429) return reply(429, { error: 'Demasiados intentos. Espera y vuelve a intentar.' });
    if (!email || !data?.session) return reply(401, { error: 'Código o contraseña inválidos.' });
    if (nextPassword !== undefined) {
        if (typeof nextPassword !== 'string' || nextPassword.length < 12 || nextPassword.includes('\0') ||
            new TextEncoder().encode(nextPassword).length > 72 || nextPassword === password) {
            return reply(400, { error: 'Elige una contraseña distinta, de al menos 12 caracteres y hasta 72 bytes.' });
        }
        const request = data.user?.app_metadata.sigma_password_pending;
        if (typeof request !== 'string' || !uuidPattern.test(request)) {
            return reply(409, { error: 'La cuenta ya no tiene un cambio de contraseña pendiente.' });
        }
        const changed = await service.auth.admin.updateUserById(data.user.id, {
            password: nextPassword, app_metadata: { sigma_password_pending: null, sigma_password_rotated: request },
        });
        if (changed.error) return reply(409, { error: 'No se confirmó el cambio. Verifica la contraseña elegida e intenta ingresar de nuevo.' });
        return reply(200, { changed: true });
    }
    return reply(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
