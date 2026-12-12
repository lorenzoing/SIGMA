import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getChallengeGuide } from '../js/ui/challenge-guide.js';

test('Guía conceptual por reto, con recurso ausente para retos no definidos', () => {
    const guide = getChallengeGuide('ch-demo-01');
    assert.equal(guide.topics.length, 4);
    assert.equal(getChallengeGuide('unknown'), null);
    assert.doesNotMatch(JSON.stringify(guide), /martes|35 minutos|75 %|80 %|16 de 20|8 de 10/i);
});
test('Los niveles muestran número y el detalle permanece en el mapa', async () => {
    const js = await readFile(new URL('../js/ui/learning.js', import.meta.url),'utf8');
    assert.match(js, /String\(index \+ 1\), 'route-node-number'/);
    assert.match(js, /map\.append\(popover\)/);
    assert.doesNotMatch(js, /\$\('route-detail'\)/);
});
