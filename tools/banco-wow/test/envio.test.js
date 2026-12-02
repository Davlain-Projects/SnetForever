// Envío de la IA (ia/envio.lua): acuses, plazos, repasos, respuestas tardías y comportamiento uniforme entre motores.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { crearMaquina } from '../src/maquina.js';
import { sinErrores } from './ayuda.js';

const maquinas = [];
const carpetas = [];
after(() => {
  maquinas.forEach((m) => m.cerrar());
  carpetas.forEach((c) => rmSync(c, { recursive: true, force: true }));
});

function nueva(opciones = {}) {
  const m = crearMaquina({ codificacion: true, ...opciones });
  maquinas.push(m);
  return m;
}

const TIMBRES = ['timbre_a', 'timbre_b', 'recibido_par', 'recibido_impar', 'vivo_a', 'vivo_b', 'presente'];
const nombreRanura = (i) => `SnetForever_R${String(i).padStart(3, '0')}`;

function conRanuras(opciones = {}, ranuras = 20) {
  const dir = mkdtempSync(join(tmpdir(), 'snf-envio-'));
  carpetas.push(dir);
  mkdirSync(join(dir, 'SnetForever', 'senales'), { recursive: true });
  for (const t of TIMBRES) writeFileSync(join(dir, 'SnetForever', 'senales', `${t}.wav`), '');
  for (let i = 1; i <= ranuras; i++) {
    mkdirSync(join(dir, nombreRanura(i)), { recursive: true });
    writeFileSync(join(dir, nombreRanura(i), `${nombreRanura(i)}.toc`), '## Interface: 16001\n## LoadOnDemand: 1\n## Dependencies: SnetForever\n\nbuzon.lua\n');
    writeFileSync(join(dir, nombreRanura(i), 'buzon.lua'), 'SNF_BUZON = nil\n');
  }
  return nueva({ addonsDir: dir, ...opciones });
}

const E = 'SnetForever.Envio';
const enviar = (m, texto = 'hola') => m.lua(`{${E}.enviar(${JSON.stringify(texto)})}`);
const estado = (m) => m.lua(`${E}.estado()`);
const fase = (m) => estado(m).fase;
const cargas = (m) => m.llamadas('C_AddOns.LoadAddOn').length;
const pulsoCrudo = (m, paridad = 'impar') => m.lua(`SnetForever.Eventos.emitir("SNF_IA_RECIBIDO", "${paridad}")`);
const pulso = (m, paridad = 'impar') => {
  pulsoCrudo(m, paridad);
  for (let i = 0; i < 4 && fase(m) === 'enviando' && m.lua('SnetForever.Franja.visible()'); i++) m.avanzar(0.6);
};
const cabecera = (m, campos) => m.lua(`SnetForever.Buzon.estadoApp = function() return ${campos} end`);
const registro = (m, id, resto) => m.lua(`SnetForever.Eventos.emitir("SNF_IA_REGISTRO", {seq = 1, pj = "x", msg = "${id}", ${resto}})`);

test('con sonido: dos repasos y CHAT_SIN_RESPUESTA a los 420 s; respuesta tardía se recoge', () => {
  const m = conRanuras();
  enviar(m);
  const id = estado(m).id;
  pulso(m);
  const base = cargas(m);
  m.avanzar(419.7);
  assert.equal(fase(m), 'pensando');
  assert.equal(cargas(m) - base, 2);
  m.avanzar(0.6);
  assert.equal(estado(m).detalle, 'CHAT_SIN_RESPUESTA');
  registro(m, id, 't = "respuesta", texto = "tarde"');
  assert.equal(fase(m), 'libre');
  sinErrores(m);
});

test('un pulso con 0 vueltas queda pendiente y no oculta la franja hasta la primera vuelta', () => {
  const m = conRanuras();
  m.lua('SnetForever.Chat.abrir()');
  enviar(m);
  assert.equal(m.lua('SnetForever.Franja.vueltas()'), 0);
  pulsoCrudo(m);
  assert.equal(fase(m), 'enviando', 'la app aún no ha podido leerlo entero');
  assert.equal(m.lua('SnetForever.Franja.visible()'), true);
  for (let i = 0; i < 40 && fase(m) === 'enviando'; i++) m.avanzar(0.25);
  assert.equal(fase(m), 'pensando', 'el acuse no se pierde');
  assert.ok(m.lua('SnetForever.Franja.vueltas()') >= 1);
  assert.equal(m.lua('SnetForever.Franja.visible()'), false);
  sinErrores(m);
});

test('con el acuse pendiente y el chat cerrado no salta CHAT_SIN_APP; al reabrir sigue', () => {
  const m = conRanuras();
  m.lua('SnetForever.Chat.abrir()');
  enviar(m);
  pulsoCrudo(m);
  m.lua('SnetForeverChat:Hide()');
  m.avanzar(46);
  assert.equal(fase(m), 'enviando');
  assert.equal(typeof estado(m).detalle === 'string', false, JSON.stringify(estado(m).detalle));
  m.lua('SnetForeverChat:Show()');
  for (let i = 0; i < 40 && fase(m) === 'enviando'; i++) m.avanzar(0.25);
  assert.equal(fase(m), 'pensando');
  sinErrores(m);
});

test('el recibido por id vale al momento, con 0 vueltas', () => {
  const m = conRanuras();
  m.lua('SnetForever.Chat.abrir()');
  enviar(m);
  m.lua(`SnetForever.Eventos.emitir("SNF_IA_RECIBIDO_ID", "${estado(m).id}")`);
  assert.equal(fase(m), 'pensando');
  sinErrores(m);
});

test('con agy, t3, claude y codex un pulso suelto en pensando no cambia plazos ni repasos', () => {
  for (const motor of ['agy', 't3', 'claude', 'codex']) {
    const m = conRanuras();
    m.lua('SnetForever.Chat.abrir()');
    cabecera(m, `{motor = "ok", motorNombre = "${motor}"}`);
    enviar(m);
    pulso(m);
    assert.equal(fase(m), 'pensando', motor);
    m.avanzar(10);
    pulso(m);
    const base = cargas(m);
    m.avanzar(100);
    assert.equal(fase(m), 'pensando', `${motor}: no baja a 90 s`);
    assert.equal(cargas(m) - base, 1, `${motor}: el repaso de los 60 s`);
    m.avanzar(309);
    assert.equal(fase(m), 'pensando', motor);
    assert.equal(cargas(m) - base, 2, `${motor}: y el de los 150 s`);
    m.avanzar(2);
    assert.equal(estado(m).detalle, 'CHAT_SIN_RESPUESTA', motor);
    sinErrores(m);
  }
});

test('no existen rutas muertas de parada ni registros sin pregunta', () => {
  const m = conRanuras();
  assert.equal(m.lua(`type(${E}.puedeParar)`), 'nil');
  assert.equal(m.lua(`type(${E}.parar)`), 'nil');
  assert.equal(m.lua('type(SnetForever.Latido)'), 'nil');
  m.lua('rawset(_G, "RESP", 0) SnetForever.escuchar("SNF_IA_RESPUESTA", function() RESP = RESP + 1 end)');
  const pj = m.lua('SnetForever.Personaje.clave()');
  m.lua(`SnetForever.Eventos.emitir("SNF_IA_REGISTRO", {seq = 100, pj = ${JSON.stringify(pj)}, msg = "otro-100", t = "respuesta", texto = "no"})`);
  assert.equal(m.lua('RESP'), 0);
  sinErrores(m);
});

test('Envio.enviar pasa modelos reales (AGY, T3, auto) sin recortar y cae a haiku si el valor no es válido', () => {
  const casos = [
    ['haiku', 'haiku'],
    ['sonnet', 'sonnet'],
    ['opus', 'opus'],
    ['auto', 'auto'],
    ['gemini-4-carbon-high', 'gemini-4-carbon-high'],
    ['claudeAgent/claude-opus-5-5', 'claudeAgent/claude-opus-5-5'],
    ['modelo invalido!', 'haiku'],
    ['', 'haiku'],
  ];
  for (const [guardado, esperado] of casos) {
    const m = conRanuras();
    m.lua(`rawset(_G, "ULTIMO_MSG", nil)
      local orig = SnetForever.JSON.codificar
      SnetForever.JSON.codificar = function(t) ULTIMO_MSG = t; return orig(t) end`);
    m.lua(`SnetForever.Ajustes.set("ia.modelo", ${JSON.stringify(guardado)})`);
    const [ok] = enviar(m, 'hola');
    assert.equal(ok, true, guardado);
    assert.equal(m.lua('ULTIMO_MSG.modelo'), esperado, `${guardado} -> ${esperado}`);
    sinErrores(m);
  }
});
