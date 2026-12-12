import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [html, shell, controller, learning] = await Promise.all([
  read('../index.html'), read('../css/shell.css'), read('../js/ui/shell.js'), read('../js/ui/learning.js'),
]);

test('App Shell exposes fixed header, navigation drawer, main workspace and context region', () => {
  for (const id of ['nav-toggle', 'nav-scrim', 'learning-sidebar', 'learning-context', 'challenge-scroll', 'challenge-footer', 'mobile-navigation', 'app-messages', 'route-map-scroll']) {
    assert.match(html, new RegExp(`id="${id}"`), `Missing shell contract element #${id}`);
  }
  assert.match(html, /class="route-map-scroll"/, 'Missing route map scroll region');
  for (const region of ['header', 'navigation', 'main', 'context', 'actions']) {
    assert.match(html, new RegExp(`data-shell-region="${region}"`));
  }
});

test('Login is viewport-fitted and suppresses document scrolling', () => {
  assert.match(shell, /body\.login-active[\s\S]*?height:\s*100dvh[\s\S]*?overflow:\s*hidden/);
  assert.match(shell, /body\.login-active footer\s*\{\s*display:\s*none/);
  assert.match(shell, /body\.login-active #login\.login[\s\S]*?height:\s*100%/);
});

test('Learning shell locks the document and grants scrolling only to declared content regions', () => {
  assert.match(shell, /body\.student-active[\s\S]*?height:\s*100dvh[\s\S]*?overflow:\s*hidden/);
  assert.match(shell, /body\.student-active main[\s\S]*?overflow:\s*hidden/);
  assert.match(shell, /body\.student-active \.route-map-scroll[\s\S]*?overflow-y:\s*auto/);
  assert.match(shell, /body\.student-active \.challenge-scroll[\s\S]*?overflow-y:\s*auto/);
  assert.match(shell, /body\.student-active #progress-view\.progress-screen[\s\S]*?overflow-y:\s*auto/);
});

test('Mobile uses four bottom destinations; desktop sidebar hides fully and opens from the hamburger', () => {
  assert.match(html, /data-mobile-action=\"stats\"/);
  assert.match(html, /data-mobile-action=\"account\"/);
  assert.match(shell, /@media \(width < 1280px\)/);
  assert.match(shell, /body\.sidebar-expanded/);
  assert.match(shell, /body\.student-active #mobile-navigation:not\(\[hidden\]\)/);
  assert.match(controller, /setDesktopSidebar/);
  assert.match(controller, /data-mobile-action/);
  assert.match(controller, /export function showShellView/);
  assert.ok(controller.includes("wideLearning = matchMedia('(min-width: 1280px)')"));
});

test('Progress metrics render icon and number first, with accessible detail on demand', () => {
  assert.match(learning, /el\('button',[\s\S]*?stat-summary/);
  assert.match(learning, /aria-label', `\$\{label\}: \$\{value\}/);
  assert.match(learning, /stat-label/);
});

test('A single metrics container moves between a wide column and compact row', () => {
  assert.equal((html.match(/id="stats"/g) ?? []).length, 1);
  assert.match(controller, /target\.prepend\(stats\)/);
  assert.match(shell, /#compact-metrics \.stats\s*\{[\s\S]*?grid-template-columns:\s*repeat\(4,/);
  assert.match(shell, /#app \.learning-context \.stats\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(learning, /metric\('XP acumulados', summary\.xp/);
  assert.match(learning, /metric\('Intentos', summary\.attempts/);
});

test('Progress view scrolls vertically only and its content cannot widen the shell', () => {
  assert.match(shell, /body\.student-active #progress-view\.progress-screen\s*\{[\s\S]*?overflow-x:\s*hidden[\s\S]*?overflow-y:\s*auto/);
  assert.match(shell, /body\.student-active \.progress-content\s*\{[\s\S]*?min-width:\s*0/);
  assert.match(shell, /body\.student-active \.progress-content > \*,[\s\S]*?body\.student-active #progress-body,[\s\S]*?max-width:\s*100%[\s\S]*?overflow-wrap:\s*anywhere/);
});
