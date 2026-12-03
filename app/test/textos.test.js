// Pruebas de paridad bilingüe ES/EN y textos de los 4 motores en textos.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as textos from '../src/textos.mjs';

const {
  TEXTOS_APP, ERRORES, ERRORES_CODEX, ERRORES_AGY, ERRORES_T3, ESTADOS_MOTOR, GUIA_IA,
  textoError, textoMotor, textoSinMotor, textoBandejaMotor, textoMotorCorto,
} = textos;

function clavesPlanas(obj, prefijo = '') {
  return Object.entries(obj).flatMap(([k, v]) => {
    const ruta = prefijo ? `${prefijo}.${k}` : k;
    return v && typeof v === 'object' && !Array.isArray(v) ? clavesPlanas(v, ruta) : [ruta];
  });
}

test('TEXTOS_APP tiene paridad exacta ES/EN en menú y diccionario completo ui sin restos de TATI', () => {
  assert.deepEqual(clavesPlanas(TEXTOS_APP.es).sort(), clavesPlanas(TEXTOS_APP.en).sort());
  assert.equal('ERRORES_TATI' in textos, false);
  for (const idioma of ['es', 'en']) {
    const m = TEXTOS_APP[idioma].menu;
    for (const k of ['configurarMotores', 'comprobar', 'motorAuto', 'motorAgy', 'motorT3', 'motorClaude', 'motorCodex']) {
      assert.ok(typeof m[k] === 'string' && m[k].length > 0, `${idioma}.menu.${k}`);
    }
    for (const prohibida of ['cerebro', 'cerebroSnetforever', 'cerebroTati', 'complementoTati']) {
      assert.equal(prohibida in m, false, `${idioma}.menu.${prohibida} debe haberse eliminado`);
    }
    assert.equal('cerebroTati' in TEXTOS_APP[idioma], false);
    const u = TEXTOS_APP[idioma].ui;
    for (const k of [
      'ventanaTitulo', 'miga', 'tituloPagina', 'activoInsignia', 'juegoCerrado',
      'idioma', 'motorActivo', 'motorEnUso', 'comprobarBtn', 'probarBtn', 'vincularT3Btn', 'guardarBtn',
      'campoModeloClaude', 'modeloClaudeAuto', 'campoModeloCodex', 'modeloCodexAuto',
      'campoBaseDirT3Corto', 'campoProyectoT3Corto', 'campoRutaT3Corto',
      'inicioWindows', 'autoActualizar',
    ]) {
      assert.ok(typeof u[k] === 'string' && u[k].length > 0, `${idioma}.ui.${k}`);
    }
    assert.match(u.t3VinculadoOk('SnetForever'), /SnetForever/);
    if (idioma === 'es') {
      assert.equal(u.pruebaOk('AGY', 250, 'OK'), 'Respuesta correcta · AGY · 0,3 s (tiempo total del agente): OK');
      assert.match(u.t3SuscripcionesHint('Antigravity, Claude'), /Suscripciones habilitadas: Antigravity, Claude/);
    } else {
      assert.equal(u.pruebaOk('AGY', 250, 'OK'), 'Reply OK · AGY · 0.3 s (total agent reply time): OK');
      assert.match(u.t3SuscripcionesHint('Antigravity, Claude'), /Enabled subscriptions: Antigravity, Claude/);
    }
  }
});

test('ERRORES, ERRORES_AGY, ERRORES_T3, ERRORES_CODEX y ESTADOS_MOTOR tienen paridad ES/EN', () => {
  for (const tabla of [ERRORES, ERRORES_CODEX, ERRORES_AGY, ERRORES_T3, ESTADOS_MOTOR]) {
    assert.deepEqual(Object.keys(tabla.es).sort(), Object.keys(tabla.en).sort());
  }
  assert.match(textoError('sin_vincular', '', 'es', 't3'), /Vincular T3 Code/);
  assert.match(textoError('sin_vincular', '', 'en', 't3'), /Link T3 Code/);
  assert.match(textoError('sin_instalar', '', 'es', 'agy'), /AGY/);
  assert.match(textoError('sin_instalar', '', 'en', 'agy'), /AGY/);
});

test('textoMotor, textoSinMotor, textoBandejaMotor y textoMotorCorto cubren los 4 motores', () => {
  assert.equal(textoMotor('agy', 'es'), 'Motor: AGY (Antigravity)');
  assert.equal(textoMotor('t3', 'en'), 'Engine: T3 Code');
  assert.equal(textoMotor('claude', 'es'), 'Motor: Claude');
  assert.equal(textoMotor('codex', 'en'), 'Engine: ChatGPT (Codex)');

  const todos = {
    agy: { estado: 'ok', version: '1.5.20' },
    t3: { estado: 'sin_vincular' },
    claude: { estado: 'sin_sesion' },
    codex: { estado: 'sin_instalar' },
  };
  assert.equal(textoBandejaMotor({ motor: 'agy' }, todos, 'es'), 'Motor: AGY (Antigravity) listo (1.5.20)');
  assert.equal(textoBandejaMotor({ motor: 'agy' }, todos, 'en'), 'Engine: AGY (Antigravity) ready (1.5.20)');
  assert.equal(textoBandejaMotor({ error: 'sin_vincular', motor: 't3' }, todos, 'es'), 'Motor: T3 Code: sin vincular');
  assert.equal(textoBandejaMotor({ error: 'sin_vincular', motor: 't3' }, todos, 'en'), 'Engine: T3 Code: not linked');

  const ninguno = {
    agy: { estado: 'sin_instalar' },
    t3: { estado: 'sin_sesion', servidorCerrado: true },
    claude: { estado: 'sin_sesion' },
    codex: { estado: 'pago_por_uso' },
  };
  const lineaSin = textoSinMotor(ninguno, 'es');
  assert.match(lineaSin, /AGY \(no instalado\)/);
  assert.match(lineaSin, /T3 Code \(servidor cerrado\)/);
  assert.match(lineaSin, /Claude Code \(sin sesión\)/);
  assert.match(lineaSin, /ChatGPT\/Codex \(pago por uso\)/);

  for (const idioma of ['es', 'en']) {
    const corto = textoMotorCorto({ error: 'sin_motor' }, ninguno, idioma);
    assert.ok(corto.length <= 63, corto);
    const listoCorto = textoMotorCorto({ motor: 'agy' }, todos, idioma);
    assert.ok(listoCorto.length <= 63 && !/\(1\.5\.20\)/.test(listoCorto), listoCorto);
  }
});

test('GUIA_IA cubre los 4 motores en ES y EN sin pedir contraseñas', () => {
  assert.equal(GUIA_IA.es.length, GUIA_IA.en.length);
  for (const idioma of ['es', 'en']) {
    const junto = GUIA_IA[idioma].join(' ');
    assert.match(junto, /AGY/);
    assert.match(junto, /T3 Code/);
    assert.match(junto, /Claude Code/);
    assert.match(junto, /Codex/);
  }
});
