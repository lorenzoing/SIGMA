import { adaptPedagogicalDraft } from './pedagogical-draft.js';

// Only an imported, unpublished draft can be changed. Every edit yields a new
// candidate, validated by the existing pedagogical adapter before acceptance.
export function editDraftVariant(source,variantId,patch){
    adaptPedagogicalDraft(source);
    const candidate=structuredClone(source);
    const variants=candidate.modules.flatMap(m=>m.levels.flatMap(l=>l.families.flatMap(f=>f.variants)));
    const target=variants.find(v=>v.id===variantId);
    if(!target)throw new Error('Variante no encontrada en el borrador.');
    for(const key of ['prompt','feedback','parameters','answer','options','tolerance']){
        if(Object.hasOwn(patch,key))target[key]=structuredClone(patch[key]);
    }
    target.version+=1;
    candidate.version+=1;
    const catalog=adaptPedagogicalDraft(candidate);
    return {source:candidate,catalog};
}
