import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [html, learning, styles] = await Promise.all([
  read('../index.html'), read('../js/ui/learning.js'), read('../css/learning.css'),
]);

test('La ruta es minimalista: no contiene encabezado ni barra de progreso', () => {
  const route = html.match(/<section id="route-view"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.ok(route);
  assert.doesNotMatch(route, /route-progress|route-topline|<h1/);
  assert.match(route, /route-map-scroll/);
});

test('Los niveles se dibujan como camino 3D de abajo hacia arriba y revelan detalle al pulsar', () => {
  assert.match(learning, /route-path-art/);
  assert.match(learning, /route-index/);
  assert.match(learning, /aria-expanded/);
  assert.match(learning, /module-popover/);
  assert.match(styles, /sigma-node-float/);
  assert.match(styles, /route-path-highlight/);
});

test('Navigation arrows scroll only the map and have accessible names', () => {
  assert.match(html, /id="route-up"[^>]*aria-label=/);
  assert.match(html, /id="route-down"[^>]*aria-label=/);
  assert.match(learning, /routeScroll\.scrollBy/);
  assert.match(learning, /prefers-reduced-motion/);
});
