import { $ } from './dom.js';
import { describeLearningSession } from '../core/learning-sessions.js';

const plannedMinutes = [32, 33, 32, 32, 30];
const statusText = {
    synced: 'Sincronizado', offline: 'Guardado local · sin conexión',
    error: 'Respaldo local · sincronización pendiente',
};
export function availablePlanModules(modules, challenges) {
    return modules.filter(module => challenges.some(challenge => challenge.moduleId === module.id));
}

export function mountAutonomy({ service, modules, challenges, beforeFinish = async () => {} }) {
    const available = availablePlanModules(modules, challenges);
    const select = $('autonomy-module');
    const goal = $('autonomy-goal');
    const slider = $('autonomy-slider');
    const reflection = $('autonomy-reflection-text');
    const planForm = $('autonomy-plan-form');
    const reflectionForm = $('autonomy-reflection-form');
    const root = $('autonomy-view');
    const status = $('autonomy-status');
    const radios = [...reflectionForm.querySelectorAll('input[type=radio]')];
    const chips = [...planForm.querySelectorAll('[data-goal]')];
    const controller = new AbortController();
    const { signal } = controller;
    let session = null, working = false, revision = 0, budget = 32, loaded = false;
    let selectedTab = 'plan';
    const listen = (node, event, handler) => node.addEventListener(event, handler, { signal });
    function announce(message, failure = false) {
        if (signal.aborted) return;
        status.textContent = message;
        status.dataset.error = String(failure);
    }
    function times() {
        const review = Number(slider.value);
        const practice = budget - review;
        $('autonomy-practice').textContent = practice + ' min';
        $('autonomy-review').textContent = review + ' min';
        $('autonomy-practice-bar').style.flex = String(practice);
        $('autonomy-review-bar').style.flex = String(review);
        $('autonomy-budget').textContent = budget + ' minutos previstos para práctica y revisión.';
        return { practiceMinutes: practice, reviewMinutes: review };
    }
    function tab(name) {
        selectedTab = name;
        $('autonomy-plan').hidden = name !== 'plan' || !available.length;
        $('autonomy-reflection').hidden = name !== 'reflection' || !available.length;
        $('autonomy-plan-tab').setAttribute('aria-pressed', String(name === 'plan'));
        $('autonomy-reflection-tab').setAttribute('aria-pressed', String(name === 'reflection'));
        root.scrollTop = 0;
    }
    function controls() {
        const ended = Boolean(session && describeLearningSession(session).observed.completedAt);
        const editable = loaded && !working && !session && available.length > 0;
        const canReflect = loaded && !working && Boolean(session) && !ended;
        select.disabled = working || !available.length;
        goal.disabled = !editable;
        slider.disabled = !editable;
        chips.forEach(chip => { chip.disabled = !editable; });
        $('autonomy-save-plan').disabled = !editable || !goal.value.trim();
        $('autonomy-save-plan').hidden = Boolean(session);
        $('autonomy-new-plan').hidden = !ended;
        $('autonomy-new-plan').disabled = working;
        reflection.disabled = !canReflect;
        radios.forEach(radio => { radio.disabled = !canReflect; });
        $('autonomy-save-reflection').disabled = !canReflect || !reflection.value.trim() || !radios.some(radio => radio.checked);
        $('autonomy-save-reflection').hidden = ended;
    }
    function render(next) {
        session = next;
        const description = next ? describeLearningSession(next) : null;
        const declared = description?.declared;
        const defaultBudget = plannedMinutes[modules.findIndex(module => module.id === select.value)] ?? 32;
        budget = declared ? declared.practiceMinutes + declared.reviewMinutes : defaultBudget;
        goal.value = declared?.goal ?? '';
        slider.max = String(declared ? budget : Math.max(0, budget - 5));
        slider.value = String(declared?.reviewMinutes ?? Math.min(10, budget));
        times();
        $('autonomy-saved-goal').textContent = declared?.goal ?? 'Guarda una meta en Mi plan para poder autoevaluarla. No necesitas completar un reto.';
        reflection.value = declared?.reflection ?? '';
        radios.forEach(radio => { radio.checked = radio.value === declared?.goalAssessment; });
        controls();
    }
    async function load({ synchronize = false } = {}) {
        const version = ++revision;
        const moduleId = select.value;
        working = true; loaded = false; controls();
        announce('Consultando tu aprendizaje…');
        try {
            const result = synchronize ? await service.sync() : null;
            const sessions = await service.list();
            if (signal.aborted || version !== revision) return;
            const matching = sessions.filter(item => item.moduleId === moduleId)
                .sort((a,b) => describeLearningSession(b).observed.startedAt.localeCompare(describeLearningSession(a).observed.startedAt));
            const active = matching.find(item => !describeLearningSession(item).observed.completedAt);
            loaded = true;
            render(active ?? matching[0] ?? null);
            announce(result ? statusText[result] ?? '' : session && describeLearningSession(session).pending ? 'Guardado local · pendiente' : '', result === 'error');
        } catch {
            if (signal.aborted || version !== revision) return;
            render(null);
            announce('No se pudo consultar el almacenamiento. Vuelve a abrir la vista.', true);
        } finally {
            if (!signal.aborted && version === revision) { working = false; controls(); }
        }
    }
    async function save(action) {
        if (working || signal.aborted || !loaded) return;
        working = true; controls();
        try {
            const saved = await action();
            if (signal.aborted) return;
            render(saved);
            announce('Guardado en este dispositivo');
            const result = await service.sync();
            if (!signal.aborted) announce(statusText[result] ?? '', result === 'error');
        } catch {
            if (!signal.aborted) announce('No se pudo guardar. Intenta nuevamente.', true);
        } finally {
            if (!signal.aborted) { working = false; controls(); }
        }
    }
    select.replaceChildren(...available.map(module => {
        const option = document.createElement('option');
        option.value = module.id; option.textContent = module.title; return option;
    }));
    $('autonomy-empty').hidden = Boolean(available.length);
    tab('plan'); render(null);
    listen(window, 'online', () => {
        if (root.hidden || working) return;
        void service.sync().then(result => {
            if (!signal.aborted && !working && !root.hidden) announce(statusText[result] ?? '', result === 'error');
        });
    });
    listen(select, 'change', () => void load());
    listen($('autonomy-plan-tab'), 'click', () => tab('plan'));
    listen($('autonomy-reflection-tab'), 'click', () => tab('reflection'));
    listen(goal, 'input', controls);
    listen(reflection, 'input', controls);
    listen(slider, 'input', times);
    radios.forEach(radio => listen(radio, 'change', controls));
    chips.forEach(chip => listen(chip, 'click', () => { goal.value = chip.dataset.goal; controls(); goal.focus(); }));
    listen(planForm, 'submit', event => {
        event.preventDefault();
        if ($('autonomy-save-plan').disabled || session) return;
        const plan = { moduleId: select.value, goal: goal.value, ...times() };
        void save(() => service.begin(plan));
    });
    listen(reflectionForm, 'submit', event => {
        event.preventDefault();
        if ($('autonomy-save-reflection').disabled || !session) return;
        const id = session.id;
        const data = { goalAssessment: radios.find(radio => radio.checked)?.value, reflection: reflection.value };
        void save(async () => { await beforeFinish(); signal.throwIfAborted(); return service.finish(id, data); });
    });
    listen($('autonomy-new-plan'), 'click', () => {
        render(null); tab('plan'); announce('Puedes establecer una nueva meta.'); goal.focus();
    });
    return {
        open() { if (available.length && !working) { tab(selectedTab); void load({ synchronize: true }); } },
        close() {
            controller.abort(); revision++;
            select.replaceChildren(); planForm.reset(); reflectionForm.reset();
            $('autonomy-saved-goal').textContent = ''; status.textContent = ''; session = null;
        },
    };
}
