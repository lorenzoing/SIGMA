import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const learning = await readFile(new URL('../js/ui/learning.js', import.meta.url), 'utf8');

test('La vista de aprendizaje solo consulta elementos presentes en index.html', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const selectors = [...learning.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]);
  assert.ok(ids.has('learning-mode'), 'El modo de aprendizaje debe existir en el HTML');
  for (const id of selectors) assert.ok(ids.has(id), `Falta el elemento #${id} en index.html`);
});

test('La vista de aprendizaje no depende de los paneles eliminados por el parche 002', () => {
  assert.doesNotMatch(learning, /route-next|route-competencies/);
});
