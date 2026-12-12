import { validatePublishedChallenge } from './question-bank.js';

const difficulty = { 1: 'basica', 2: 'intermedia', 3: 'avanzada' };
const levelLabels = ['reconocer', 'aplicar', 'justificar_transferir'];
const expectedModules = 5;

export function pilotModuleMetadata(module) {
    return { id: module.id, title: module.title, description: module.objective, status: 'draft' };
}

function adaptFamily(family, level, seenIds) {
    if (!Array.isArray(family.variants) || family.variants.length !== 2) {
        throw new Error('Se esperaban dos variantes para ' + family.id);
    }
    const [first] = family.variants;
    const variants = family.variants.map(source => {
        const { id, version, variant_id, family_id, difficulty: sourceDifficulty, competency, content, ...question } = source;
        if (!id || seenIds.has(id) || family_id !== family.id || sourceDifficulty !== level.id ||
            competency !== first.competency || content !== first.content || !Number.isSafeInteger(version) || version < 1) {
            throw new Error('Variante incompatible: ' + id);
        }
        seenIds.add(id);
        return { ...question, id: variant_id, version, sourceQuestionId: id, sourceDifficulty };
    });
    return {
        id: family.id, version: first.version, competency: first.competency,
        content: first.content, difficulty: difficulty[level.id], variants,
    };
}

// Drafts are adapted for local inspection. The student app only loads the
// public catalog and the separate locked pilot module metadata.
export function adaptPedagogicalDraft(source) {
    if (source?.schema !== 'sigma-pedagogical-draft-1' || source.mode !== 'pilot' ||
        source.status !== 'draft_for_researcher_review' || !Array.isArray(source.modules) ||
        source.modules.length !== expectedModules) throw new Error('Fuente pedagógica inválida.');
    const seenModules = new Set();
    const seenQuestions = new Set();
    const challenges = source.modules.map(module => {
        if (seenModules.has(module.id) || typeof module.objective !== 'string' || !module.objective.trim() ||
            !Array.isArray(module.levels) || module.levels.length !== levelLabels.length ||
            !Array.isArray(module.guide) || !module.guide.length ||
            module.guide.some(line => typeof line !== 'string' || !line.trim())) {
            throw new Error('Módulo pedagógico inválido: ' + module.id);
        }
        seenModules.add(module.id);
        const levels = module.levels.map((level, index) => {
            if (level.id !== index + 1 || level.label !== levelLabels[index] ||
                !Array.isArray(level.families) || level.families.length !== 2) {
                throw new Error('Nivel pedagógico inválido: ' + module.id);
            }
            return level.families.map(family => adaptFamily(family, level, seenQuestions));
        });
        const slot = ({ competency, content, difficulty }) => ({ competency, content, difficulty });
        return validatePublishedChallenge({
            id: module.id, moduleId: module.id, title: module.title, version: source.version,
            mode: 'pilot', status: 'draft', blueprint: levels.flat().map(slot),
            levels: levels.map((families, index) => ({
                id: module.levels[index].id, label: module.levels[index].label, blueprint: families.map(slot),
            })),
            transferBlueprint: levels[2].map(slot),
            guide: { title: module.title, paragraphs: [...module.guide] },
            bank: { id: module.id, version: source.version, mode: 'pilot', questions: levels.flat() },
        });
    });
    return { modules: source.modules.map(pilotModuleMetadata), challenges };
}
