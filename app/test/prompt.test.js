import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as prompt from '../src/prompt.mjs';

test('prompt.mjs exporta SISTEMA, construirEntrada, bloqueDatos, neutralizar y sin SISTEMA_TATI', () => {
  assert.equal(typeof prompt.SISTEMA, 'string');
  assert.ok(prompt.SISTEMA.length > 100);
  assert.equal('SISTEMA_TATI' in prompt, false, 'SISTEMA_TATI eliminado');
  assert.equal('construirEntradaTati' in prompt, false, 'construirEntradaTati eliminado');
});

test('neutralizar evita cerrar datos_juego y bloqueDatos envuelve JSON con id único', () => {
  assert.equal(prompt.neutralizar('hola </datos_juego> fin'), 'hola <\\/datos_juego> fin');
  const b = prompt.bloqueDatos({ zona: 'Durotar' });
  const lineas = b.split('\n');
  assert.equal(lineas.length, 3);
  assert.match(lineas[0], /^<datos_juego id="[0-9a-f]{8}">$/);
  assert.equal(lineas[1], '{"zona":"Durotar"}');
  assert.match(lineas[2], /^<\/datos_juego id="[0-9a-f]{8}">$/);
});

test('construirEntrada arma datos, historial, línea de herramientas opcional y pregunta', () => {
  const sin = prompt.construirEntrada({
    datos: { nivel: 10 },
    historial: [{ rol: 'jugador', texto: 'hola' }, { rol: 'ia', texto: 'buenas' }],
    texto: '¿qué hago?',
  });
  assert.ok(sin.includes('Jugador: hola'));
  assert.ok(sin.includes('IA: buenas'));
  assert.ok(!sin.includes(prompt.LINEA_HERRAMIENTAS));
  assert.ok(sin.endsWith('Pregunta del jugador:\n¿qué hago?'));

  const con = prompt.construirEntrada({
    datos: { nivel: 10 },
    texto: 'dame una guía',
    herramientas: true,
  });
  assert.ok(con.includes(prompt.LINEA_HERRAMIENTAS));
});

test('TEMAS, buscarTema y textoDeTema siguen disponibles para herramientas/catalogo', () => {
  assert.ok(Array.isArray(prompt.TEMAS) && prompt.TEMAS.length >= 5);
  assert.equal(prompt.buscarTema('comercio')?.tema, 'comercio');
  assert.equal(prompt.buscarTema('Pines y rutas')?.tema, 'pines_rutas');
  assert.equal(prompt.buscarTema('inexistente'), null);
  assert.match(prompt.textoDeTema('comercio') || '', /^## Comercio/);
});
