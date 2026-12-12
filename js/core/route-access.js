// Progression is an educational UI rule, not a substitute for server authorization.
export const routeChallengeId = module => module.challenge ?? module.id;
export function moduleCompleted(module, attempts, mode, challenges) {
    const id=routeChallengeId(module);
    return attempts.some(attempt => {
        if(attempt.mode!==mode || attempt.moduleId!==module.id || attempt.challengeId!==id ||
            !attempt.responses?.length || attempt.responses[0].attemptKind==='transfer') return false;
        const publication=challenges.find(c=>c.id===id && c.mode===mode && c.version===attempt.challengeVersion);
        const expected=publication?.blueprint?.length ?? publication?.questions?.length;
        return Boolean(expected && attempt.responses.length===expected && attempt.completedAt);
    });
}
export function moduleAvailable(module, modules, attempts, mode, challenges) {
    if(!module || !((mode==='demo' && module.status==='demo') || (mode==='pilot' && module.status==='published'))) return false;
    if(!challenges.some(c=>c.id===routeChallengeId(module) && c.mode===mode && c.moduleId===module.id &&
        (mode==='demo' || c.status==='published'))) return false;
    if(!module.requires)return true;
    const prerequisite=modules.find(m=>m.id===module.requires);
    return Boolean(prerequisite && prerequisite!==module && moduleCompleted(prerequisite,attempts,mode,challenges));
}
