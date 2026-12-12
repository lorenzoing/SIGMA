// A challenge may be associated with a voluntary, previously opened plan.
// Tracking failures never prevent a mathematical attempt from being saved.
export function attachAutonomyActivity(service, run, warn = () => {}) {
    if (!service) return null;
    const attempt = { attemptId: run.id, attemptKind: run.kind };
    let chain = (async () => {
        const session = await service.recover(run.challenge.moduleId);
        if (!session) return null;
        await service.recordAttemptStarted(session.id, attempt);
        return session.id;
    })().catch(() => { warn(); return null; });
    function enqueue(action) {
        chain = chain.then(async id => {
            if (id) await action(id);
            return id;
        }).catch(() => { warn(); return null; });
        return chain;
    }
    return {
        settled: () => chain,
        guideOpened: () => enqueue(id => service.recordGuideOpen(id)),
        completed: () => enqueue(id => service.recordAttemptCompleted(id, attempt)),
    };
}
