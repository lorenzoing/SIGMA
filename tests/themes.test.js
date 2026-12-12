import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveColorMode, resolveRouteTheme } from '../js/ui/themes.js';

test('Temas: apariencia manual y del sistema', () => {
    assert.equal(resolveColorMode('light', true), 'light');
    assert.equal(resolveColorMode('dark', false), 'dark');
    assert.equal(resolveColorMode('system', true), 'dark');
    assert.equal(resolveColorMode('system', false), 'light');
    assert.equal(resolveColorMode('unknown', true), 'light');
});
test('Temas: escenarios reconocidos y respaldo visual seguro', () => {
    for (const theme of ['sigma','nature','cosmic']) assert.equal(resolveRouteTheme(theme), theme);
    assert.equal(resolveRouteTheme('future-theme'), 'sigma');
});
test('Temas: usa la vista del shell y la API de preferencias existente', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
    assert.match(html, /data-view="themes"/);
    assert.match(html, /data-shell-view="themes" data-shell-scroll/);
    assert.match(app, /mountThemes\(preferences\)/);
});
