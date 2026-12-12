import { $ } from './dom.js';

const compact = matchMedia('(max-width: 72rem)'); // administración
const wideLearning = matchMedia('(min-width: 1280px)');
const mobile = matchMedia('(max-width: 46rem)');
const navToggle = $('nav-toggle');
const scrim = $('nav-scrim');
const account = $('account-menu');
const messages = $('app-messages');
const mobileNavigation = $('mobile-navigation');
const activeClasses = ['login-active', 'student-active', 'challenge-active', 'admin-active'];
let mode = 'login';
let activeDrawer;

function navigation() {
    return $(mode === 'admin' ? 'admin-sidebar' : 'learning-sidebar');
}

function syncMobileActions() {
    const profile = mobileNavigation.querySelector('[data-mobile-action="account"]');
    profile?.setAttribute('aria-expanded', String(account.open));
    profile?.classList.toggle('active', account.open);
}

function drawerState(kind, restoreFocus = false) {
    const previous = activeDrawer;
    activeDrawer = kind;
    document.body.classList.toggle('nav-open', kind === 'nav');
    scrim.hidden = !kind;
    navToggle.setAttribute('aria-expanded', String(kind === 'nav'));
    navToggle.setAttribute('aria-label', kind === 'nav' ? 'Cerrar navegación' : 'Expandir menú');
    const workspace = mode === 'admin' ? document.querySelector('.admin-workspace') : document.querySelector('.workspace');
    if (workspace) workspace.inert = Boolean(kind);
    if (kind === 'nav') navigation().querySelector('button:not([hidden])')?.focus();
    $('compact-metrics').inert = Boolean(kind);
    syncMobileActions();
    if(mode==='admin'&&!compact.matches) setAdminSidebar();
    if (!kind && restoreFocus && previous) {
        navToggle.focus();
    }
}

function setDesktopSidebar(expanded) {
    document.body.classList.toggle('sidebar-expanded', expanded);
    navToggle.setAttribute('aria-expanded', String(expanded));
    navToggle.setAttribute('aria-label', expanded ? 'Contraer menú' : 'Expandir menú');
}

let desktopSidebarExpanded = true;
let adminSidebarExpanded = true;
function setAdminSidebar() {
    const wide=!compact.matches;
    document.body.classList.toggle('admin-sidebar-collapsed', mode==='admin' && wide && !adminSidebarExpanded);
    if(mode==='admin' && wide){
        navToggle.setAttribute('aria-expanded',String(adminSidebarExpanded));
        navToggle.setAttribute('aria-label',adminSidebarExpanded?'Contraer menú':'Expandir menú');
    }
}
function placeMetrics() {
    const stats = $('stats');
    const target = wideLearning.matches ? $('learning-context') : $('compact-metrics');
    if (stats.parentElement !== target) target.prepend(stats);
    if (mode === 'learning' && wideLearning.matches) setDesktopSidebar(desktopSidebarExpanded);
    else if (!wideLearning.matches) document.body.classList.remove('sidebar-expanded');
}

export function showShellMode(nextMode) {
    drawerState(undefined);
    mode = nextMode;
    document.body.classList.remove('themes-active');
    $('theme-context').hidden = true;
    document.body.classList.remove(...activeClasses);
    document.body.classList.toggle('login-active', mode === 'login');
    document.body.classList.toggle('admin-active', mode === 'admin');
    document.body.classList.toggle('student-active', mode === 'learning' || mode === 'challenge');
    document.body.classList.toggle('challenge-active', mode === 'challenge');
    $('login').hidden = mode !== 'login';
    $('app').hidden = mode !== 'learning' && mode !== 'challenge';
    $('account-home').hidden = mode !== 'admin';
    $('back').hidden = mode !== 'challenge';
    navToggle.hidden = mode !== 'learning' && mode !== 'admin';
    navToggle.setAttribute('aria-controls', navigation().id);
    mobileNavigation.hidden = mode !== 'learning';
    $('open-themes').hidden = mode !== 'learning';
    $('open-autonomy').hidden = mode !== 'learning';
    account.open = false;
    messages.open = false;
    placeMetrics();
    setAdminSidebar();
    syncMobileActions();
}

export function showShellView(name) {
    const views = [...document.querySelectorAll('[data-shell-view]')];
    const selected = views.find(view => view.dataset.shellView === name);
    if (!selected) throw new RangeError('Vista SIGMA desconocida: ' + name);
    showShellMode(['challenge','microinteraction'].includes(name) ? 'challenge' : 'learning');
    for (const view of views) view.hidden = view !== selected;
    document.body.classList.toggle('themes-active', name === 'themes');
    $('theme-context').hidden = name !== 'themes';
    document.querySelectorAll('[data-view]').forEach(button => {
        const active = button.dataset.view === name;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    });
    $('back').hidden = name === 'route';
    return selected;
}

function toggleDrawer(kind) {
    if (mode === 'admin' ? !compact.matches : wideLearning.matches) return;
    account.open = false;
    messages.open = false;
    if (activeDrawer === kind) drawerState(undefined, true);
    else drawerState(kind);
}

navToggle.addEventListener('click', () => {
    if(mode==='admin' && !compact.matches){adminSidebarExpanded=!adminSidebarExpanded;setAdminSidebar();return;}
    if (wideLearning.matches && mode === 'learning') {
        desktopSidebarExpanded = !desktopSidebarExpanded;
        setDesktopSidebar(desktopSidebarExpanded);
        return;
    }
    toggleDrawer('nav');
});
scrim.addEventListener('click', () => drawerState(undefined, true));
compact.addEventListener('change', () => {
    if (mode === 'admin') {drawerState(undefined);setAdminSidebar();}
});
wideLearning.addEventListener('change', () => {
    if (mode === 'learning') {
        drawerState(undefined);
        if (!wideLearning.matches) document.body.classList.remove('sidebar-expanded');
    }
    placeMetrics();
});
mobile.addEventListener('change', () => {
    drawerState(undefined);
    mobileNavigation.hidden = mode !== 'learning';
});

$('learning-sidebar').addEventListener('click', event => {
    if (activeDrawer === 'nav' && event.target.closest('[data-view]')) drawerState(undefined);
}, { capture: true });
$('admin-navigation').addEventListener('click', event => {
    if (activeDrawer === 'nav' && event.target.closest('button')) drawerState(undefined);
}, { capture: true });

mobileNavigation.addEventListener('click', event => {
    const action = event.target.closest('[data-mobile-action]')?.dataset.mobileAction;
    if (!action) return;
    if (action === 'stats') {
        if (document.body.classList.contains('themes-active')) mobileNavigation.querySelector('[data-view="progress"]')?.click();
        $('stats').querySelector('button')?.focus();
        return;
    }
    if (action === 'account') {
        drawerState(undefined);
        messages.open = false;
        account.open = !account.open;
        syncMobileActions();
    }
});

account.addEventListener('toggle', () => {
    if (account.open) {
        if (activeDrawer) drawerState(undefined);
        messages.open = false;
    }
    syncMobileActions();
});
account.addEventListener('click', event => {
    if (event.target.closest('button')) account.open = false;
});
messages.addEventListener('toggle', () => {
    if (messages.open) {
        account.open = false;
        if (activeDrawer) drawerState(undefined);
    }
});
document.addEventListener('click', event => {
    const mobileAccountTrigger = event.target.closest('[data-mobile-action="account"]');
    if (!account.contains(event.target) && !mobileAccountTrigger) account.open = false;
    if (!messages.contains(event.target)) messages.open = false;
    syncMobileActions();
});
document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (account.open) {
        account.open = false;
        account.querySelector('summary').focus();
    } else if (messages.open) {
        messages.open = false;
        messages.querySelector('summary').focus();
    } else if (activeDrawer) {
        drawerState(undefined, true);
    }
});
