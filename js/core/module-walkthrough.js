import { accountRecordStorage } from './learning-session-storage.js';

// Only a publication with explicit ordered levels matching its mathematical
// blueprint can emit checkpoints. Legacy DEMO has no such boundary.
export function levelBoundaries(publication) {
    const levels = publication?.levels;
    if (!Array.isArray(levels) || levels.length !== 3 ||
        levels.some((level, index) => level.id !== index + 1 || !Array.isArray(level.blueprint) || !level.blueprint.length)) return null;
    const flat = levels.flatMap(level => level.blueprint);
    const same = (a,b) => a && b && ['competency','content','difficulty'].every(key => a[key] === b[key]);
    if (!Array.isArray(publication.blueprint) || flat.length !== publication.blueprint.length ||
        !flat.every((slot,index) => same(slot,publication.blueprint[index]))) return null;
    let end=0;
    return levels.map(level => ({ levelId:level.id, end: end+=level.blueprint.length }));
}
export function newWalkthrough(publication, catalog, attempts) {
    if (!levelBoundaries(publication) || !catalog?.forModule(publication.mode, publication.moduleId).length ||
        attempts.some(attempt => attempt.mode===publication.mode && attempt.moduleId===publication.moduleId &&
            attempt.responses?.length && attempt.responses[0].attemptKind!=='transfer')) return false;
    return true;
}
export function snapshotRun(run, phase) {
    const { id, challenge, kind, index, responses, startedAt, completedAt, saved }=run;
    return structuredClone({ id, challenge, kind, index, responses, startedAt, completedAt, saved, phase });
}
export function createWalkthroughStorage(student, storage=accountRecordStorage(
    `sigma-walkthrough-v1-${student.mode}-${student.id}`, 'modules'
)) {
    return {
        async load(publication) {
            const found=(await storage.list()).find(item=>item.id===publication.moduleId);
            const run=found?.run;
            return run && run.challenge.id===publication.id && run.challenge.version===publication.version &&
                run.challenge.mode===student.mode ? run : null;
        },
        save(run, phase) {
            return storage.change(run.challenge.moduleId,()=>({id:run.challenge.moduleId,run:snapshotRun(run,phase)}));
        },
        clear(moduleId) { return storage.change(moduleId,()=>({id:moduleId,run:null})); },
        close:()=>storage.close(),
    };
}
