// O Safari apaga o que o site guardou depois de 7 dias sem visita, e aqui isso é a lista
// inteira. O lembrete de backup tem de dizer, nas duas línguas, e voltar no prazo certo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('o lembrete para o Safari existe nas duas línguas e diz o prazo', () => {
  const textos = [...js.matchAll(/backup_nag_7: '([^']+)'/g)].map(m => m[1]);
  assert.equal(textos.length, 2);
  assert.match(textos[0], /7 dias/);
  assert.match(textos[1], /7 days/);
});

test('só o motor que apaga recebe o prazo de 7 dias, e o site instalado não', () => {
  const linha = js.match(/var ERASES = (.*);/)[1];
  const vale = (gesto, instalado, standalone) => new Function('window', 'navigator', 'matchMedia', `return ${linha}`)(gesto ? { GestureEvent: 1 } : {}, { standalone }, () => ({ matches: instalado }));
  assert.equal(vale(true, false, undefined), true);
  assert.equal(vale(true, true, undefined), false);
  assert.equal(vale(true, false, true), false);
  assert.equal(vale(false, false, undefined), false);
  assert.match(js, /\(ERASES \? 7 : 30\) \* 864e5/);
});
