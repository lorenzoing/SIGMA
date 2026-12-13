import { clients, serve, uuidPattern } from '../_shared/sigma.ts';

serve(async (req, body, reply) => {
    const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return reply(401, { error: 'Inicia sesión.' });
    const { request_id: id, operation, password } = body;
    if (typeof id !== 'string' || !uuidPattern.test(id) || !['create', 'reset'].includes(String(operation)) ||
        typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72) {
        return reply(400, { error: 'Verifica la solicitud y usa una contraseña de al menos 12 caracteres y hasta 72 bytes.' });
    }
    const { browser, service } = clients(token);
    const verified = await browser.auth.getUser(token);
    if (verified.error || !verified.data.user) return reply(401, { error: 'La sesión no es válida.' });
    // PostgreSQL checks permissions and the live session at reservation, claim and completion.
    const reservation = await browser.rpc('sigma_auth_begin', {
        p_id: id, p_operation: operation,
        p_data: { code: body.code, email: body.email, mode: body.mode, target: body.target, reason: body.reason },
    });
    if (reservation.error || !reservation.data) {
        const status = reservation.error?.code === '42501' ? 403 : reservation.error?.code === '23505' ? 409 : 400;
        return reply(status, { error: status === 403 ? 'Se requiere una sesión administrativa autorizada y permiso vigente.' :
            status === 409 ? 'El código, correo o solicitud están en conflicto.' : 'Verifica los datos de la solicitud.' });
    }
    const requestId = reservation.data;
    const claim = crypto.randomUUID();
    const pending = (status = 503) => reply(status, { error: 'La operación quedó pendiente de confirmar. Reintenta la misma solicitud.', request_id: requestId });
    try {
        const state = await service.rpc('sigma_auth_service', { p_id: requestId, p_claim: claim });
        if (state.error || !state.data) return pending(state.error?.code === '42501' ? 403 : 503);
        if (state.data.complete) return reply(200, { complete: true, request_id: requestId,
            ...(operation === 'create' && body.mode === 'staff' ? { email_confirmation: 'unknown' } : {}) });
        if (state.data.busy) return pending(409);
        let isStudent = false;
        if (state.data.operation === 'reset') {
            const { data: student, error } = await service.from('students')
                .select('id').eq('id', state.data.target).maybeSingle();
            if (error) return pending();
            isStudent = Boolean(student);
        }
        if (!state.data.applied) {
            if (state.data.operation === 'create') {
                await service.auth.admin.createUser({ email: state.data.email, password, email_confirm: state.data.mode !== 'staff',
                    app_metadata: { sigma_create_request: requestId, sigma_password_pending: requestId } });
            } else {
                const updated = await service.auth.admin.updateUserById(state.data.target, {
                    password, ...(isStudent ? { email_confirm: true } : {}),
                    app_metadata: { sigma_reset_request: requestId, sigma_password_pending: requestId },
                });
                if (updated.error) return pending();
            }
            // Auth can commit even when its response is lost. The durable marker is authoritative.
        }
        if (state.data.operation === 'reset' && state.data.applied && isStudent) {
            const confirmed = await service.auth.admin.updateUserById(state.data.target, { email_confirm: true });
            if (confirmed.error) return pending();
        }
        const confirmation = await service.rpc('sigma_auth_service', { p_id: requestId, p_claim: claim, p_finish: true });
        if (confirmation.error || !confirmation.data?.complete) return pending(confirmation.error?.code === '42501' ? 403 : 503);
        const needsConfirmation = state.data.operation === 'create' && state.data.mode === 'staff';
        let emailConfirmation = 'pending_delivery';
        if (needsConfirmation) {
            try {
                const delivery = await clients().browser.auth.resend({ type: 'signup', email: state.data.email });
                if (!delivery.error) emailConfirmation = 'sent';
            } catch {
                // Auth and the profile are already committed. A provider outage affects delivery only.
            }
        }
        return reply(200, { complete: true, request_id: requestId,
            ...(needsConfirmation ? { email_confirmation: emailConfirmation } : {}) });
    } catch {
        return pending();
    }
});
