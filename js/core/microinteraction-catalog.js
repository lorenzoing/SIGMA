const identifier = /^[a-z][a-z0-9_-]{0,79}$/;
const single = ids => ids.length === 1;
export const microinteractionFormats = {
    goal_cards: single, estimated_time: single, perceived_autonomy: single,
    time_strategy: single, time_perception: single,
    strategy_selection: (ids, definition) => definition.visual.multiple === false ? single(ids) : ids.length > 0,
};

const stages = [
    [1, 'before', 'goal_setting'],
    [1, 'after', 'time_management'],
    [2, 'after', 'learning_evaluation'],
    [3, 'after', 'self_reflection'],
];

export function createMicrointeractionCatalog(source, formats = microinteractionFormats) {
    const definitions = new Map();
    const modules = new Map();
    for (const module of source.modules) {
        const moduleKey = `${module.mode}:${module.id}`;
        if (!identifier.test(module.id ?? '') || !['demo', 'pilot'].includes(module.mode) ||
            modules.has(moduleKey)) throw new TypeError('Módulo de microinteracciones inválido.');
        const latest = new Map();
        for (const checkpoint of module.checkpoints) {
            const template = source.templates[checkpoint.template];
            const { id, version } = checkpoint;
            const key = `${module.mode}:${id}:${version}`;
            if (!template || !identifier.test(id ?? '') || !Number.isSafeInteger(version) || version < 1 ||
                definitions.has(key)) throw new TypeError('Identidad de microinteracción inválida.');
            const { order, levelId, moment, dimension, format, prompt, options, visual } = template;
            const stage = stages[order - 1];
            if (!stage || stage[0] !== levelId || stage[1] !== moment || stage[2] !== dimension ||
                !Object.hasOwn(formats, format) || typeof formats[format] !== 'function' ||
                typeof prompt !== 'string' || !prompt.trim() || !visual || typeof visual !== 'object' ||
                !Array.isArray(options) || !options.length || options.length > 20 ||
                options.some(option => !identifier.test(option?.id ?? '') || typeof option.label !== 'string' || !option.label.trim()) ||
                new Set(options.map(option => option.id)).size !== options.length) {
                throw new TypeError('Definición de microinteracción inválida.');
            }
            const definition = { ...template, id, version, mode: module.mode, moduleId: module.id };
            const previous = latest.get(order);
            if (previous && previous.id !== id) throw new TypeError('La identidad de la etapa debe ser estable.');
            if (!previous || previous.version < version) latest.set(order, definition);
            definitions.set(key, structuredClone(definition));
        }
        if (latest.size !== stages.length) throw new TypeError('El módulo requiere cuatro etapas.');
        modules.set(moduleKey, [...latest.values()].sort((a, b) => a.order - b.order));
    }
    return {
        forModule: (mode, moduleId) => structuredClone(modules.get(`${mode}:${moduleId}`) ?? []),
        get: (mode, id, version) => structuredClone(definitions.get(`${mode}:${id}:${version}`)),
        validateAnswer(definition, ids) {
            if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
                !ids.every(id => definition.options.some(option => option.id === id)) ||
                !formats[definition.format](ids, definition)) throw new TypeError('Selección inválida.');
            return [...ids];
        },
    };
}
