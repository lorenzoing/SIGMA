import { DEFAULT_PREFERENCES } from '../core/preferences.js';
import { $ } from './dom.js';

const modes=[{id:'light',name:'Claro',icon:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'},{id:'dark',name:'Oscuro',icon:'<path d="M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15Z"/>'},{id:'system',name:'Sistema',icon:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>'}];
const scenes=[{id:'sigma',name:'SIGMA clásico',sub:'Geometría y violeta',light:['#f2eafd','#e3d6f4','#9a75d2','#7855af','#bda3e9','#f4ce77'],dark:['#2c2440','#403358','#9070cc','#5c448e','#a892de','#e4bc68']},{id:'nature',name:'Bosque',sub:'Colinas y verdes suaves',light:['#e8f1e4','#cfe2bb','#79a66d','#527b48','#a7c893','#e4c079'],dark:['#21382f','#385141','#6e9e77','#42684e','#91b994','#c4af72']},{id:'cosmic',name:'Cósmico',sub:'Órbitas y estrellas',light:['#30304d','#464060','#8e76c9','#6550a1','#b2a0e4','#f5c878'],dark:['#19172b','#302a48','#8668c9','#543b95','#b0a0e4','#efbd69']}];
function icon(path){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';}
function modeArt(id){
const draw=(dark,x=0,w=148)=>{const bg=dark?'#201a2d':'#eee9f6',card=dark?'#372e47':'#fff',fg=dark?'#a89ac4':'#887a9f';return '<g transform="translate('+x+' 0)"><rect width="'+w+'" height="90" fill="'+bg+'"/><rect x="5" y="5" width="'+(w-10)+'" height="12" rx="3" fill="'+card+'"/><rect x="10" y="8" width="6" height="6" rx="2" fill="#8a62db"/><rect x="5" y="22" width="'+(w*.24)+'" height="63" rx="4" fill="'+card+'"/><rect x="'+(w*.32)+'" y="22" width="'+(w*.63)+'" height="30" rx="5" fill="'+card+'"/><rect x="'+(w*.32)+'" y="57" width="'+(w*.63)+'" height="28" rx="5" fill="'+card+'"/><path d="M12 30h10m-10 8h13m-10 8h8" stroke="'+fg+'" stroke-width="2" stroke-linecap="round"/><path d="M'+(w*.38)+' 30h'+(w*.38)+'m-'+(w*.38)+' 8h'+(w*.23)+'" stroke="'+fg+'" stroke-width="2" stroke-linecap="round"/></g>';};
return '<svg class="theme-mode-art" viewBox="0 0 148 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+(id==='system'?draw(false,0,74)+draw(true,74,74):draw(id==='dark'))+'</svg>';
}
let svgCount=0;
function routeArt(scene,dark,tall=false){
const c=scene[dark?'dark':'light'], [bg,land,road,edge,highlight,accent]=c,uid='map'+(++svgCount);
const decor=scene.id==='nature'?'<g fill="'+land+'" stroke="'+edge+'" stroke-width="1.5"><path d="M21 65l12-20 12 20zM30 55l10-20 10 20zM105 159l12-20 12 20z"/><rect x="32" y="65" width="3" height="8" stroke="none"/></g>':scene.id==='cosmic'?'<g fill="'+accent+'"><circle cx="20" cy="28" r="2"/><circle cx="116" cy="56" r="2.5"/><circle cx="24" cy="133" r="1.8"/><circle cx="114" cy="105" r="1.5"/><path d="m34 82 2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/></g><circle cx="112" cy="30" r="12" fill="'+land+'"/><ellipse cx="112" cy="30" rx="18" ry="5" fill="none" stroke="'+highlight+'" transform="rotate(-24 112 30)"/>':'<g transform="rotate(-12 25 98)"><rect x="14" y="88" width="23" height="23" rx="6" fill="'+accent+'"/><text x="25" y="104" text-anchor="middle" font-size="15" font-weight="800" fill="#765018">Δ</text></g><text x="111" y="73" fill="'+edge+'" font-size="18" font-weight="750">π</text>';
return '<svg '+(tall?'':'class="theme-scene-art"')+' viewBox="0 0 140 '+(tall?'245':'170')+'" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="'+uid+'" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+highlight+'"/><stop offset="1" stop-color="'+road+'"/></linearGradient></defs><rect width="140" height="245" fill="'+bg+'"/><ellipse cx="7" cy="35" rx="37" ry="33" fill="'+land+'"/><ellipse cx="138" cy="144" rx="37" ry="47" fill="'+land+'"/><ellipse cx="7" cy="211" rx="36" ry="27" fill="'+land+'"/>'+decor+'<path d="M67 260 C34 223 116 202 96 169 S29 146 44 111 S115 89 94 64 S34 48 48 23 S73 8 66 -10" fill="none" stroke="#201833" stroke-opacity=".15" stroke-width="19" transform="translate(0 4)"/><path d="M67 260 C34 223 116 202 96 169 S29 146 44 111 S115 89 94 64 S34 48 48 23 S73 8 66 -10" fill="none" stroke="'+edge+'" stroke-width="19"/><path d="M67 260 C34 223 116 202 96 169 S29 146 44 111 S115 89 94 64 S34 48 48 23 S73 8 66 -10" fill="none" stroke="url(#'+uid+')" stroke-width="15"/><path d="M67 260 C34 223 116 202 96 169 S29 146 44 111 S115 89 94 64 S34 48 48 23 S73 8 66 -10" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="1 5" stroke-linecap="round"/>'+[[48,23],[94,64],[44,111],[96,169],[67,237]].filter(p=>tall||p[1]<170).map((p,i)=>'<g transform="translate('+p[0]+' '+p[1]+')"><circle cy="3.5" r="10" fill="'+(i===4?'#137d65':edge)+'"/><circle r="10" stroke="#fff" stroke-width="1.5" fill="'+(i===4?'#37c5a0':'#e5dff0')+'"/>'+'<text text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="800" fill="'+(i===4?'#fff':'#52495f')+'">'+(5-i)+'</text>'+'</g>').join('')+'</svg>';
}
function card(name, item, art, isScene=false){return '<label class="theme-choice '+(isScene?'scene-card':'')+'"><input type="radio" name="'+name+'" value="'+item.id+'"><span class="theme-check" aria-hidden="true">✓</span>'+art+'<span class="theme-label">'+(item.icon?icon(item.icon):'')+item.name+'</span>'+(item.sub?'<span class="theme-sub">'+item.sub+'</span>':'')+'</label>'}

/** Unknown theme IDs fall back visually without writing a preference. */
export function resolveRouteTheme(theme) {
    return scenes.find(scene => scene.id === theme)?.id ?? 'sigma';
}
export function resolveColorMode(mode, prefersDark) {
    return mode === 'dark' || (mode === 'system' && prefersDark) ? 'dark' : 'light';
}

export function mountThemes(store) {
    const root = document.documentElement;
    const system = matchMedia('(prefers-color-scheme: dark)');
    const modeGroup = $('theme-mode-group'), routeGroup = $('theme-route-group');
    const modeCards = $('theme-modes'), sceneCards = $('theme-scenes');
    const status = $('theme-status'), reset = $('theme-reset');
    let saving = false, localError = false, selectionOwner = null, lastPaint;
    modeCards.innerHTML = modes.map(mode => card('color_mode', mode, modeArt(mode.id))).join('');
    sceneCards.innerHTML = scenes.map(scene => card('route_theme', scene, routeArt(scene, false), true)).join('');

    function paint(snapshot = store.getSnapshot()) {
        if (snapshot.userId !== selectionOwner) {
            selectionOwner = snapshot.userId;
            localError = false;
        }
        const values = snapshot.values ?? DEFAULT_PREFERENCES;
        const mode = resolveColorMode(values.color_mode, system.matches);
        const theme = resolveRouteTheme(values.route_theme);
        root.dataset.colorMode = mode;
        root.dataset.routeTheme = theme;
        const key = mode + ':' + theme + ':' + values.color_mode;
        if (lastPaint !== key) {
            lastPaint = key;
            modeCards.querySelectorAll('input').forEach(input => input.checked = input.value === values.color_mode);
            sceneCards.querySelectorAll('input').forEach(input => input.checked = input.value === theme);
            sceneCards.querySelectorAll('.theme-scene-art').forEach((art, index) => {
                art.outerHTML = routeArt(scenes[index], mode === 'dark');
            });
            const selected = scenes.find(scene => scene.id === theme);
            document.querySelectorAll('[data-theme-preview]').forEach(node => node.innerHTML = routeArt(selected, mode === 'dark', true));
            document.querySelectorAll('[data-theme-name]').forEach(node => node.textContent = selected.name);
            $('theme-preview-mode').textContent = modes.find(item => item.id === values.color_mode)?.name ?? 'Claro';
        }
        // Reassert radio state after a local write failure (the native control may have changed).
        modeCards.querySelectorAll('input').forEach(input => input.checked = input.value === values.color_mode);
        sceneCards.querySelectorAll('input').forEach(input => input.checked = input.value === theme);
        const disabled = !snapshot.userId || snapshot.status === 'loading' || saving;
        modeGroup.disabled = routeGroup.disabled = reset.disabled = disabled;
        const messages = {
            inactive: 'Inicia sesión para personalizar.', loading: 'Cargando preferencias…',
            local: 'Preferencias locales', pending: 'Cambio guardado en este dispositivo · pendiente de sincronizar',
            synced: 'Preferencias sincronizadas', error: 'Preferencias locales · no se pudo sincronizar',
        };
        status.textContent = localError ? 'No se pudo guardar el cambio. Inténtalo de nuevo.' : saving ? 'Guardando cambio…' : (messages[snapshot.status] ?? '');
        status.dataset.error = String(localError || snapshot.status === 'error');
    }

    async function update(patch) {
        const owner = store.getSnapshot().userId;
        if (saving || !owner) return;
        saving = true; localError = false;
        // Do not repaint selection until the local transaction confirms it.
        modeGroup.disabled = routeGroup.disabled = reset.disabled = true;
        status.textContent = 'Guardando cambio…';
        try { await store.update(patch); }
        catch { if (store.getSnapshot().userId === owner) localError = true; }
        finally { saving = false; paint(); }
    }

    $('themes-view').addEventListener('change', event => {
        const input = event.target;
        if (input.matches('input[name="color_mode"], input[name="route_theme"]')) void update({ [input.name]: input.value });
    });
    reset.addEventListener('click', () => void update({ ...DEFAULT_PREFERENCES }));
    store.subscribe(paint);
    system.addEventListener('change', () => paint());
}
