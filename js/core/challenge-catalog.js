import { validatePublishedChallenge } from './question-bank.js';

const cacheName = 'sigma-demo-catalog-v1';

function normalizeCatalog(raw, mode) {
    if (!Array.isArray(raw?.modules) || !Array.isArray(raw?.challenges)) {
        throw new Error('Catálogo de retos inválido.');
    }
    const publications = raw.challenges
        .filter(challenge => challenge?.mode === mode && challenge.status !== 'draft')
        .map(validatePublishedChallenge)
        .sort((left, right) => right.version - left.version);
    const keys = new Set();
    for (const challenge of publications) {
        const key = JSON.stringify([challenge.id, challenge.version]);
        if (keys.has(key)) throw new Error('Versión de reto duplicada en el catálogo.');
        keys.add(key);
    }
    return { modules: raw.modules, challenges: publications,
        ...(raw.microinteractions ? { microinteractions: raw.microinteractions } : {}) };
}

// Sources return { modules, challenges }. An authenticated source can replace
// the static loader without giving the selector access to Supabase or storage.
export async function loadChallengeCatalog(mode, source, {
    cacheStorage = globalThis.caches, baseUrl = globalThis.location?.href,
} = {}) {
    const key = mode === 'demo' && baseUrl ? new URL('./data/demo-catalog-cache', baseUrl) : null;
    const cache = key && cacheStorage ? await cacheStorage.open(cacheName).catch(() => null) : null;
    let raw;
    try {
        raw = await source(mode);
    } catch (error) {
        const cached = await cache?.match(key).catch(() => null);
        if (!cached) throw error;
        return normalizeCatalog(await cached.json(), mode);
    }
    const catalog = normalizeCatalog(raw, mode);
    if (cache && catalog.challenges.length) {
        await cache.put(key, Response.json(catalog)).catch(() => {});
    }
    return catalog;
}
