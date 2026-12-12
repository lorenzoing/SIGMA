import { $, button, el } from './dom.js';
import { competencies } from '../core/engine.js';
import {routeChallengeId,moduleCompleted,moduleAvailable} from '../core/route-access.js';

function meter(label, value, max) {
    const bar = el('progress', undefined, 'meter');
    bar.max = max;
    bar.value = value;
    bar.setAttribute('aria-label', label);
    return bar;
}

function icon(name) {
    const paths = {
        xp: 'M13 2 4 14h7l-1 8 10-12h-7z',
        level: 'm12 2 9 6v8l-9 6-9-6V8z M8 12l4-4 4 4 M12 8v9',
        streak: 'M12 22c-5 0-8-3-8-7 0-3 2-5 4-7 0 3 2 4 2 4 3-4 3-7 2-10 6 4 8 8 8 13 0 4-3 7-8 7z',
        done: 'm5 12 4 4L19 6',
        play: 'm8 5 12 7-12 7z',
        lock: 'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4',
    };
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
}

function metric(label, value, symbol) {
    const card = el('button', undefined, `stat stat-${symbol}`);
    card.type = 'button';
    const summary = el('span', undefined, 'stat-summary');
    const mark = el('span', undefined, 'stat-icon');
    mark.append(icon(symbol));
    const number = el('strong', value);
    summary.append(mark, number);
    card.title = `${label}: ${value}`;
    card.setAttribute('aria-label', `${label}: ${value}`);
    card.append(summary, el('span', label, 'stat-label'));
    return card;
}

function consecutivePracticeDays(attempts) {
    const dayKey = date => date.toDateString();
    const days = new Set(attempts.map(attempt => dayKey(new Date(attempt.completedAt))));
    const day = new Date();
    if (!days.has(dayKey(day))) day.setDate(day.getDate() - 1);
    let count = 0;
    while (days.has(dayKey(day))) {
        count++;
        day.setDate(day.getDate() - 1);
    }
    return count;
}

function buildRouteTrack(modules) {
    const scroll = $('route-map-scroll');
    const list = $('module-list');
    const count = modules.length;
    const step = 300;
    const height = Math.max(step * count, step * 2);
    const xPattern = [200, 288, 116, 280, 152, 320, 100, 250];
    const points = modules.map((item, index) => ({
        x: xPattern[index % xPattern.length],
        y: (count - index - 0.5) * step,
    })).reverse();
    let pathData = '';
    points.forEach((point, index) => {
        if (index === 0) {
            pathData = `M ${point.x} ${point.y}`;
            return;
        }
        const previous = points[index - 1];
        const middleY = (previous.y + point.y) / 2;
        pathData += ` C ${previous.x} ${middleY}, ${point.x} ${middleY}, ${point.x} ${point.y}`;
    });

    let art = scroll.querySelector('.route-path-art');
    if (!art) {
        art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        art.classList.add('route-path-art');
        art.setAttribute('aria-hidden', 'true');
        art.setAttribute('focusable', 'false');
        art.innerHTML = '<defs><linearGradient id="sigma-road-gradient" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#c9b6ed"/><stop offset=".5" stop-color="#a78adf"/><stop offset="1" stop-color="#8764c5"/></linearGradient></defs><path class="route-path-shadow"></path><path class="route-path-base"></path><path class="route-path-surface"></path><path class="route-path-highlight"></path>';
        scroll.insertBefore(art, list);
    }
    art.setAttribute('viewBox', `0 0 400 ${height}`);
    art.setAttribute('preserveAspectRatio', 'none');
    art.style.height = `${height}px`;
    art.querySelector('.route-path-shadow').setAttribute('d', pathData);
    art.querySelector('.route-path-base').setAttribute('d', pathData);
    art.querySelector('.route-path-highlight').setAttribute('d', pathData);
    art.querySelector('.route-path-surface').setAttribute('d', pathData);
    list.style.height = `${height}px`;
    list.style.setProperty('--route-count', count);
    list.style.setProperty('--route-step', `${step}px`);
    return { xPattern, step, height };
}

let currentDetail;
function closeRouteDetail() {
    if (!currentDetail) return;
    const { node, popover, row } = currentDetail;
    popover.hidden = true;
    row.append(popover);
    node.setAttribute('aria-expanded', 'false');
    node.classList.remove('selected');
    currentDetail = undefined;
}
function placeRouteDetail() {
    if (!currentDetail) return;
    const { node, popover } = currentDetail;
    const map = routeScroll.parentElement;
    const bounds = map.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom || !bounds.width) {
        closeRouteDetail();
        return;
    }
    if (popover.parentElement !== map) map.append(popover);
    const gap = 12, pad = 8;
    const x = rect.left + rect.width / 2 - bounds.left;
    const y = rect.top + rect.height / 2 - bounds.top;
    const width = Math.min(280, bounds.width - 2 * pad);
    popover.style.width = width + 'px';
    const height = popover.offsetHeight;
    const clamp = (v, low, high) => Math.max(low, Math.min(v, high));
    let left, top, side;
    if (bounds.width - (x + rect.width / 2) - gap - pad >= width) {
        side = 'right'; left = x + rect.width / 2 + gap; top = y - height / 2;
    } else if (x - rect.width / 2 - gap - pad >= width) {
        side = 'left'; left = x - rect.width / 2 - gap - width; top = y - height / 2;
    } else {
        left = x - width / 2;
        const above = y - rect.height / 2 - gap - height;
        side = above >= pad || bounds.height - y < y ? 'above' : 'below';
        top = side === 'above' ? above : y + rect.height / 2 + gap;
    }
    left = clamp(left, pad, bounds.width - width - pad);
    top = clamp(top, pad, bounds.height - height - pad);
    popover.dataset.side = side;
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';
    popover.style.setProperty('--bubble-x', clamp(x - left, 16, width - 16) + 'px');
    popover.style.setProperty('--bubble-y', clamp(y - top, 16, height - 16) + 'px');
}

document.addEventListener('pointerdown', event => {
    if (currentDetail && !currentDetail.node.contains(event.target) && !currentDetail.popover.contains(event.target)) closeRouteDetail();
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && currentDetail) {
        const node = currentDetail.node;
        closeRouteDetail();
        node.focus();
    }
});

function updateRouteArrows() {
    const scroll = $('route-map-scroll');
    $('route-up').disabled = scroll.scrollTop <= 2;
    $('route-down').disabled = scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 2;
}
const routeScroll = $('route-map-scroll');
routeScroll.addEventListener('scroll', () => { updateRouteArrows(); placeRouteDetail(); }, { passive: true });
new ResizeObserver(() => { updateRouteArrows(); placeRouteDetail(); }).observe(routeScroll);
for (const [id, direction] of [['route-up', -1], ['route-down', 1]]) {
    $(id).addEventListener('click', () => routeScroll.scrollBy({
        top: direction * routeScroll.clientHeight * .72,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }));
}

export function showLearningRoute({ modules, attempts, summary, mode, start, challenges = [] }) {
    $('stats').replaceChildren(
        metric('XP acumulados', summary.xp, 'xp'),
        metric('Nivel', summary.level, 'level'),
        metric('Racha · días', consecutivePracticeDays(attempts), 'streak'),
        metric('Intentos', summary.attempts, 'done'),
    );
    closeRouteDetail();
    const available = item => moduleAvailable(item,modules,attempts,mode,challenges);
    const completed = item => available(item) && moduleCompleted(item,attempts,mode,challenges);
    const track = buildRouteTrack(modules);
    const list = $('module-list');
    list.replaceChildren(...modules.map((item, index) => {
        const open = available(item);
        const done = completed(item);
        const row = el('li', undefined, 'module route-level');
        const x = track.xPattern[index % track.xPattern.length] / 4;
        row.style.setProperty('--route-index', index);
        row.style.top = `${(modules.length - index - 1) * track.step}px`;
        row.style.height = `${track.step}px`;
        row.style.setProperty('--route-x', `${x}%`);
        row.dataset.popoverSide = x > 54 ? 'left' : 'right';
        row.classList.toggle('completed', done);
        row.classList.toggle('live', open && !done);
        row.classList.toggle('locked', !open);

        const node = button('', 'node route-node', event => {
            const wasOpen = currentDetail?.node === node;
            closeRouteDetail();
            if (!wasOpen) {
                currentDetail = { node, popover, row };
                popover.hidden = false;
                placeRouteDetail();
                node.classList.add('selected');
                node.setAttribute('aria-expanded', 'true');
                if (event.detail === 0) popover.focus();
            }
        });
        node.append(el('span', String(index + 1), 'route-node-number'));
        node.setAttribute('aria-label', `Módulo ${index + 1}: ${item.title}. ${done ? 'Completado' : open ? 'Disponible' : 'Próximamente'}. Pulsa para ver detalles.`);
        node.setAttribute('aria-expanded', 'false');
        node.setAttribute('aria-controls', `module-popover-${index}`);
        node.title = `Módulo ${index + 1}`;

        const popover = el('div', undefined, 'module-popover');
        popover.id = `module-popover-${index}`;
        popover.tabIndex = -1;
        popover.setAttribute('role', 'group');
        popover.setAttribute('aria-label', `Detalles del módulo ${index + 1}`);
        popover.hidden = true;
        popover.classList.add('route-bubble');
        const status = done ? 'Completado' : open ? 'Disponible' : 'Próximamente';
        popover.append(
            el('span', `MÓDULO ${String(index + 1).padStart(2, '0')} · ${status}`, 'module-state'),
            el('h3', item.title),
            el('p', item.description),
        );
        if (open) {
            popover.append(button(done ? 'Repetir reto' : 'Comenzar reto', 'primary route-start', () => { closeRouteDetail(); start(routeChallengeId(item)); }));
        } else {
            popover.append(el('span', item.requires ? 'Completa el módulo anterior para desbloquear este reto.' : 'Este nivel estará disponible próximamente.', 'module-hint'));
        }
        row.append(node, popover);
        return row;
    }));

    const scroll = $('route-map-scroll');
    requestAnimationFrame(() => {
        if (scroll.clientHeight) scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight;
        updateRouteArrows();
    });
}

export function showLearningProgress(summary) {
    const target = $('progress-body');
    target.replaceChildren(
        el('h2', 'Competencias matemáticas'),
        el('p', summary.attempts ? `${summary.attempts} intentos completos. Incluye repeticiones.`
            : 'Completa tu primer reto para ver tus resultados aquí.'),
    );
    for (const competency of summary.competencies) {
        const name = competencies[competency.id];
        const row = el('div', undefined, 'competency');
        const result = competency.total
            ? `${competency.correct} de ${competency.total} aciertos (${Math.round(competency.correct / competency.total * 100)} %)`
            : 'Sin respuestas registradas';
        row.append(el('strong', name), el('p', result));
        if (competency.total) row.append(meter(`${name}. ${result}`, competency.correct, competency.total));
        target.append(row);
    }
    $('export').disabled = !summary.attempts;
}
