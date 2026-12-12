import { $, el, button } from './dom.js';

// Resources are attached to the whole challenge, never derived from individual
// questions, selected answers, correct answers or feedback.
const resources = {
    'ch-demo-01': {
        title: 'Datos, razones y porcentajes',
        topics: [
            ['Magnitudes y unidades', 'Una magnitud representa una cantidad medible. Antes de comparar datos, revisa que estén expresados en unidades equivalentes.'],
            ['Razones y proporciones', 'Una razón relaciona dos cantidades. Una proporción expresa la igualdad entre dos razones. Las fracciones equivalentes conservan el mismo valor.'],
            ['Porcentaje', 'Un porcentaje expresa una cantidad por cada cien. Puede representarse como fracción con denominador 100 o como número decimal.'],
            ['Interpretación de datos', 'Las tablas y los gráficos organizan información. Revisa las etiquetas, la escala, las unidades y el contexto antes de interpretar los valores.'],
        ],
    },
};

export function getChallengeGuide(challengeId, moduleGuide) {
    return moduleGuide ?? resources[challengeId] ?? null;
}

export function showChallengeGuide(challengeId, moduleGuide) {
    const guide = $('challenge-guide');
    const toggle = $('toggle-challenge-guide');
    const resource = getChallengeGuide(challengeId, moduleGuide);
    guide.replaceChildren();
    guide.hidden = !resource;
    toggle.hidden = !resource;
    toggle.setAttribute('aria-expanded', 'false');
    guide.classList.remove('guide-open');
    if (!resource) return;
    const heading = el('div', undefined, 'guide-heading');
    heading.append(el('strong', 'Guía del tema'), button('Cerrar', 'ghost guide-close', () => {
        guide.classList.remove('guide-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
    }));
    guide.append(heading, el('h2', resource.title));
    for (const text of resource.paragraphs ?? []) guide.append(el('p', text));
    for (const [title, text] of resource.topics ?? []) {
        const section = el('section', undefined, 'guide-topic');
        section.append(el('h3', title), el('p', text));
        guide.append(section);
    }
}
const toggle = typeof document === 'undefined' ? null : $('toggle-challenge-guide');
if (toggle) {
    toggle.addEventListener('click', () => {
        const guide = $('challenge-guide');
        const open = guide.classList.toggle('guide-open');
        toggle.setAttribute('aria-expanded', String(open));
        if (open) guide.focus();
    });
    document.addEventListener('keydown', event => {
        const guide = $('challenge-guide');
        if (event.key === 'Escape' && guide.classList.contains('guide-open')) {
            guide.classList.remove('guide-open');
            toggle.setAttribute('aria-expanded', 'false');
            toggle.focus();
        }
    });
}
