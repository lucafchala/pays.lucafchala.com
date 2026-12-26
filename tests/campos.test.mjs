// Campo com letra menor que 16 px: o Safari do iPhone dá zoom na página inteira ao
// tocar nele, e ela não volta. Não quebra nada, só aparece no aparelho.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('no toque, os campos têm 16 px, e a regra vem depois da que ela corrige', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const base = css.search(/^input, select \{[^}]*font-size: 13px/m), toque = css.indexOf('@media (pointer: coarse) { input, select { font-size: 16px; } }');
  assert.ok(base > 0 && toque > base, `base ${base}, toque ${toque}`);
});
