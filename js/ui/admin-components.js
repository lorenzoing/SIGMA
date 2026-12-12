import { el, button } from './dom.js';

const icons = {
    home: 'M3 10 12 3l9 7v11H3z M9 21v-7h6v7',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 8 M19 15a4 4 0 0 1 3 4v2',
    roles: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 12l2 2 4-4',
    audit: 'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4',
    bank: 'M4 5h16v14H4z M8 9h8 M8 13h8 M8 16h4',
    modules: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    results: 'M4 19V5 M4 19h17 M8 15v-4 M13 15V7 M18 15V4',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
    arrow: 'M8 5l7 7-7 7',
    refresh: 'M20 11a8 8 0 1 0-2 6 M20 4v7h-7',
};
export function adminIcon(name) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    const path=document.createElementNS(ns,'path'); path.setAttribute('d',icons[name]??icons.arrow);
    svg.append(path);return svg;
}
export function navItem(name,icon,handler) {
    const item=button('','nav',handler);
    item.append(adminIcon(icon),el('span',name,'admin-nav-label'));
    item.title=name;item.setAttribute('aria-label',name);
    return item;
}
export function sectionHeading(title,description) {
    const header=el('header',undefined,'admin-page-heading');
    header.append(el('h2',title));
    if(description)header.append(el('p',description));
    return header;
}
export const labels={active:'Activo',inactive:'Inactivo',archived:'Archivado',pending:'Pendiente',staff:'Equipo',demo:'Demostración',pilot:'Participante',published:'Publicado',draft:'Borrador',planned:'Previsto'};
export function badge(value) {
    const tag=el('span',labels[value]??value,'admin-badge');
    if(['active','published','demo'].includes(value))tag.classList.add('is-positive');
    if(['inactive','archived','pending','draft','planned'].includes(value))tag.classList.add('is-muted');
    return tag;
}
export function metric(label,value,detail,icon) {
    const box=el('div',undefined,'admin-metric');
    box.append(adminIcon(icon),el('span',label,'admin-metric-label'),el('strong',String(value)),el('small',detail));
    return box;
}
export function actionCard(title,description,icon,handler) {
    const card=button('','admin-action-card',handler);
    const inner=el('span',undefined,'admin-action-text');inner.append(el('strong',title),el('span',description));
    card.append(adminIcon(icon),inner,adminIcon('arrow'));return card;
}
export function disclosure(title,sub,extra=[]) {
    const details=el('details',undefined,'admin-item');
    const summary=el('summary',undefined,'admin-item-summary');
    const text=el('span',undefined,'admin-item-text');text.append(el('strong',title));
    if(sub)text.append(el('small',sub));
    const tags=el('span',undefined,'admin-item-badges');tags.append(...extra);
    summary.append(text,tags,adminIcon('arrow'));
    details.append(summary);return details;
}
export function disclosureForm(title,form) {
    const wrap=disclosure(title,'');
    wrap.classList.add('admin-form-disclosure');wrap.append(form);return wrap;
}
export function pagination(offset,hasNext,onPrev,onNext) {
    const row=el('div',undefined,'admin-pagination');
    const back=button('Anterior','ghost',onPrev);back.disabled=offset===0;
    const next=button('Siguiente','ghost',onNext);next.disabled=!hasNext;
    row.append(back,el('span','Página '+(Math.floor(offset/40)+1)),next);return row;
}
