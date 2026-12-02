// Elección de motor (AGY, T3 Code, Claude Code o Codex) y despacho de la pregunta.
// Con stubs de `comprobar` y `preguntar`: nunca se lanzan los CLIs reales.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  MOTORES,
  VALORES_MOTOR,
  elegirMotor,
  traducirModelo,
  preguntar,
  estadoMotor,
  neutralizarError,
} from '../src/motor.mjs';
import { textoSinMotorTodos, textoErrorMotor, textoDetalleMotor, textoPistaMotorOk, ERRORES_AGY, ERRORES_T3 } from '../src/textos-motores.mjs';

const DATOS = mkdtempSync(join(tmpdir(), 'snf-motor-'));
const DATOS_ANTES = process.env.SNF_DATOS;
process.env.SNF_DATOS = DATOS;
after(() => {
  if (DATOS_ANTES === undefined) delete process.env.SNF_DATOS;
  else process.env.SNF_DATOS = DATOS_ANTES;
  rmSync(DATOS, { recursive: true, force: true });
});
const avisosMotor = () => {
  const ruta = join(DATOS, 'registro.log');
  return existsSync(ruta) ? readFileSync(ruta, 'utf8').split('\n').filter((l) => l.includes('config.motor')) : [];
};

const OK = { estado: 'ok' };
const NO_OK = ['sin_instalar', 'sin_sesion', 'sin_vincular', 'servidor_cerrado', 'pago_por_uso', 'desconocido'];
const est = (claude, codex, agy = 'sin_instalar', t3 = 'sin_instalar') => ({
  agy: { estado: agy },
  t3: { estado: t3 },
  claude: { estado: claude },
  codex: { estado: codex },
});

function falsos() {
  const llamadas = [];
  const moduloLegacy = (nombre) => ({
    preguntar: async (c, opciones) => {
      llamadas.push({ motor: nombre, c, opciones });
      return { ok: true, texto: `respuesta de ${nombre}`, ms: 5 };
    },
  });
  const moduloNuevo = (nombre) => ({
    preguntar: async (opciones) => {
      llamadas.push({ motor: nombre, c: opciones.programa, opciones });
      return { ok: true, texto: `respuesta de ${nombre}`, ms: 5 };
    },
  });
  return {
    llamadas,
    modulos: {
      agy: moduloNuevo('agy'),
      t3: moduloNuevo('t3'),
      claude: moduloLegacy('claude'),
      codex: moduloLegacy('codex'),
    },
    programas: {
      agy: { ruta: 'a', tipo: 'exe' },
      t3: { ruta: 't', tipo: 'cmd' },
      claude: { ruta: 'c', tipo: 'exe' },
      codex: { ruta: 'x', tipo: 'exe' },
    },
  };
}

test('MOTORES y VALORES_MOTOR exponen los 4 motores en orden agy -> t3 -> claude -> codex', () => {
  assert.deepEqual(MOTORES, ['agy', 't3', 'claude', 'codex']);
  assert.deepEqual(VALORES_MOTOR, ['auto', 'agy', 't3', 'claude', 'codex']);
});

test('auto: prioridad agy -> t3 -> claude -> codex y soporte de config.ordenMotores', () => {
  assert.equal(elegirMotor({ motor: 'auto' }, est('ok', 'ok', 'ok', 'ok')).motor, 'agy');
  assert.equal(elegirMotor({ motor: 'auto' }, est('ok', 'ok', 'sin_sesion', 'ok')).motor, 't3');
  assert.equal(elegirMotor({ motor: 'auto' }, est('ok', 'ok', 'sin_instalar', 'sin_vincular')).motor, 'claude');
  assert.equal(elegirMotor({ motor: 'auto' }, est('sin_sesion', 'ok', 'sin_instalar', 'sin_instalar')).motor, 'codex');
  assert.equal(elegirMotor({ motor: 'auto', ordenMotores: ['codex', 't3'] }, est('ok', 'ok', 'ok', 'ok')).motor, 'codex');
  assert.equal(elegirMotor({ motor: 'auto', ordenMotores: ['t3', 'agy'] }, est('ok', 'ok', 'ok', 'ok')).motor, 't3');
  const e = est('sin_instalar', 'pago_por_uso', 'sin_instalar', 'sin_instalar');
  assert.deepEqual(elegirMotor({ motor: 'auto' }, e), { error: 'sin_motor', estados: e });
});

test('motor ausente o no válido vale auto y registra aviso una sola vez por valor', () => {
  for (const motor of [undefined, null, '', 'otro', 5, {}]) {
    assert.equal(elegirMotor({ motor }, est('sin_sesion', 'ok')).motor, 'codex', String(motor));
    assert.equal(elegirMotor({ motor }, est('ok', 'ok')).motor, 'claude');
  }
  const antes = avisosMotor().length;
  for (let k = 0; k < 3; k++) assert.equal(elegirMotor({ motor: 'Claude' }, est('ok', 'ok')).motor, 'claude');
  const tras = avisosMotor().slice(antes);
  assert.equal(tras.length, 1, tras.join(' / '));
  assert.match(tras[0], /\[aviso\] config\.motor no válido \("Claude"\): se usa «auto»/);
  for (const motor of [undefined, ...VALORES_MOTOR]) elegirMotor({ motor }, est('ok', 'ok', 'ok', 'ok'));
  assert.equal(avisosMotor().length - antes, 1, 'ausente o válido no avisa');
});

test('motores forzados: solo si están ok; si no, error con su estado y nunca cambia de motor', () => {
  for (const m of MOTORES) {
    assert.equal(elegirMotor({ motor: m }, est('ok', 'ok', 'ok', 'ok')).motor, m);
    for (const s of NO_OK) {
      const todos = { agy: OK, t3: OK, claude: OK, codex: OK, [m]: { estado: s } };
      assert.deepEqual(elegirMotor({ motor: m }, todos), { error: s, motor: m }, `${m}/${s}`);
    }
  }
});

test('seguridad: ningún estado que no sea exactamente ok elige motor ni hereda por prototipo', () => {
  const raros = ['OK', 'ok ', 'okay', '', undefined, null, true, 1, {}, 'limite'];
  for (const modo of VALORES_MOTOR) {
    for (const s of [...NO_OK, ...raros]) {
      assert.ok(elegirMotor({ motor: modo }, est(s, s, s, s)).error, `${modo}/${String(s)}`);
    }
  }
  const proto = { agy: Object.create({ estado: 'ok' }), t3: Object.create({ estado: 'ok' }), claude: Object.create({ estado: 'ok' }), codex: Object.create({ estado: 'ok' }) };
  assert.equal(elegirMotor({ motor: 'auto' }, proto).error, 'sin_motor');
});

test('traducirModelo: slugs directos y auto/defecto en los 4 motores; niveles clásicos traducidos en codex', () => {
  for (const m of ['agy', 't3']) {
    assert.equal(traducirModelo(m, 'haiku'), 'haiku');
    assert.equal(traducirModelo(m, 'sonnet'), 'sonnet');
    assert.equal(traducirModelo(m, 'opus'), 'opus');
    assert.equal(traducirModelo(m, 'auto'), 'auto');
    assert.equal(traducirModelo(m, 'defecto'), 'defecto');
    assert.equal(traducirModelo(m, 'gemini-4-neon-high'), 'gemini-4-neon-high');
    assert.equal(traducirModelo(m, 'claudeAgent/claude-opus-5-5'), 'claudeAgent/claude-opus-5-5');
    assert.equal(traducirModelo(m, ''), 'haiku');
    assert.equal(traducirModelo(m, 'modelo invalido!'), 'haiku');
    assert.equal(traducirModelo(m, null), 'haiku');
  }
  assert.equal(traducirModelo('claude', 'haiku'), 'haiku');
  assert.equal(traducirModelo('claude', 'sonnet'), 'sonnet');
  assert.equal(traducirModelo('claude', 'opus'), 'opus');
  assert.equal(traducirModelo('claude', 'fable'), 'fable');
  assert.equal(traducirModelo('claude', 'auto'), 'auto');
  assert.equal(traducirModelo('claude', 'defecto'), 'defecto');
  assert.equal(traducirModelo('claude', 'claude-opus-5-5'), 'claude-opus-5-5');
  assert.equal(traducirModelo('claude', 'claudeAgent/claude-opus-5-5'), 'haiku');
  assert.equal(traducirModelo('claude', 'modelo invalido!'), 'haiku');
  assert.equal(traducirModelo('claude', ''), 'haiku');

  assert.equal(traducirModelo('codex', 'haiku'), 'rapido');
  assert.equal(traducirModelo('codex', 'sonnet'), 'listo');
  assert.equal(traducirModelo('codex', 'opus'), 'listo');
  assert.equal(traducirModelo('codex', 'fable'), 'listo');
  assert.equal(traducirModelo('codex', 'auto'), 'auto');
  assert.equal(traducirModelo('codex', 'defecto'), 'defecto');
  assert.equal(traducirModelo('codex', 'gpt-6.2-sol'), 'gpt-6.2-sol');
  assert.equal(traducirModelo('codex', 'claudeAgent/claude-opus-5-5'), 'rapido');
  assert.equal(traducirModelo('codex', 'modelo invalido!'), 'rapido');
  assert.equal(traducirModelo('codex', ''), 'rapido');
});

test('preguntar despacha a AGY y T3 pasando configAgy, configT3, nueva y pj', async () => {
  const f = falsos();
  const cfg = { agy: { modelo: 'm-agy' }, t3: { baseDir: 'C:\\b', proyecto: 'C:\\p' } };
  const rAgy = await preguntar({
    config: cfg,
    estados: est('ok', 'ok', 'ok', 'ok'),
    iaModelo: 'opus',
    sistema: 'S',
    entrada: 'E',
    nueva: true,
    pj: 'Hero-R',
    ...f,
  });
  assert.deepEqual(rAgy, { ok: true, texto: 'respuesta de agy', ms: 5, motor: 'agy' });
  assert.equal(f.llamadas[0].opciones.iaModelo, 'opus');
  assert.deepEqual(f.llamadas[0].opciones.configAgy, cfg.agy);
  assert.equal(f.llamadas[0].opciones.nueva, true);
  assert.equal(f.llamadas[0].opciones.pj, 'Hero-R');

  const rT3 = await preguntar({
    config: { ...cfg, motor: 't3' },
    estados: est('ok', 'ok', 'ok', 'ok'),
    iaModelo: 'sonnet',
    sistema: 'S',
    entrada: 'E',
    nueva: false,
    pj: 'Hero-R',
    ...f,
  });
  assert.deepEqual(rT3, { ok: true, texto: 'respuesta de t3', ms: 5, motor: 't3' });
  assert.deepEqual(f.llamadas[1].opciones.configT3, cfg.t3);
  assert.equal(f.llamadas[1].opciones.pj, 'Hero-R');
});

test('preguntar en modo auto hace respaldo al siguiente motor listo ante limite o sin_sesion (y nunca en forzado)', async () => {
  const f = falsos();
  f.modulos.agy.preguntar = async () => {
    f.llamadas.push({ motor: 'agy' });
    return { ok: false, tipo: 'limite', detalle: '429', ms: 2 };
  };
  f.modulos.t3.preguntar = async () => {
    f.llamadas.push({ motor: 't3' });
    return { ok: false, tipo: 'sin_sesion', detalle: 'cerrado', ms: 3 };
  };
  const r = await preguntar({
    config: { motor: 'auto' },
    estados: est('ok', 'ok', 'ok', 'ok'),
    iaModelo: 'haiku',
    sistema: 'S',
    entrada: 'E',
    ...f,
  });
  assert.equal(r.ok, true);
  assert.equal(r.motor, 'claude');
  assert.deepEqual(f.llamadas.map((x) => x.motor), ['agy', 't3', 'claude']);

  // En modo forzado NO hace respaldo aunque falle por limite
  const g = falsos();
  g.modulos.agy.preguntar = async () => {
    g.llamadas.push({ motor: 'agy' });
    return { ok: false, tipo: 'limite', detalle: '429', ms: 2 };
  };
  const rForzado = await preguntar({
    config: { motor: 'agy' },
    estados: est('ok', 'ok', 'ok', 'ok'),
    iaModelo: 'haiku',
    sistema: 'S',
    entrada: 'E',
    ...g,
  });
  assert.equal(rForzado.ok, false);
  assert.equal(rForzado.motor, 'agy');
  assert.equal(rForzado.tipo, 'limite');
  assert.equal(g.llamadas.length, 1);

  // Ante fallo genérico tampoco cambia de motor
  const h = falsos();
  h.modulos.agy.preguntar = async () => {
    h.llamadas.push({ motor: 'agy' });
    return { ok: false, tipo: 'tiempo', detalle: 'tiempo agotado', ms: 2 };
  };
  const rTiempo = await preguntar({
    config: { motor: 'auto' },
    estados: est('ok', 'ok', 'ok', 'ok'),
    iaModelo: 'haiku',
    sistema: 'S',
    entrada: 'E',
    ...h,
  });
  assert.equal(rTiempo.ok, false);
  assert.equal(rTiempo.tipo, 'tiempo');
  assert.equal(h.llamadas.length, 1);
});

test('Codex neutraliza líneas ERROR: y recibe herramientas.mcp; Claude recibe herramientas', async () => {
  const f = falsos();
  const herramientas = { mcpConfig: 'C:\\m.json', nombres: ['buscar_guias'], mcp: { command: 'node', args: ['a'], nombres: ['buscar_guias'] } };
  await preguntar({ config: { motor: 'codex' }, estados: est('ok', 'ok'), iaModelo: 'haiku', sistema: 'ERROR: s', entrada: 'ERROR: e', herramientas, ...f });
  assert.equal(f.llamadas[0].opciones.sistema, ' ERROR: s');
  assert.equal(f.llamadas[0].opciones.entrada, ' ERROR: e');
  assert.equal(f.llamadas[0].opciones.mcp, herramientas.mcp);
  assert.equal(neutralizarError('a\u2028ERROR: b'), 'a\u2028 ERROR: b');

  await preguntar({ config: { motor: 'claude', claude: { modelo: 'claude-opus-5-5' } }, estados: est('ok', 'ok'), iaModelo: 'auto', sistema: 'ERROR: s', entrada: 'ERROR: e', herramientas, ...f });
  assert.equal(f.llamadas[1].opciones.herramientas, herramientas);
  assert.equal(f.llamadas[1].opciones.entrada, 'ERROR: e');
  assert.equal(f.llamadas[1].opciones.modelo, 'auto');
  assert.deepEqual(f.llamadas[1].opciones.configClaude, { modelo: 'claude-opus-5-5' });
});

test('textoDetalleMotor y textoPistaMotorOk dan un resumen limpio sin dobles paréntesis ))', () => {
  const okEs = textoDetalleMotor({ estado: 'ok', catalogoModelos: [{ id: 'a', nombre: 'Gemini 4 (High)' }, { id: 'b', nombre: 'Gemini 4 (Low)' }] }, 'es');
  const okEn = textoDetalleMotor({ estado: 'ok', catalogoModelos: [{ id: 'a', nombre: 'Gemini 4 (High)' }, { id: 'b', nombre: 'Gemini 4 (Low)' }] }, 'en');
  assert.equal(okEs, 'Listo para responder en el juego · 2 modelos disponibles');
  assert.equal(okEn, 'Ready to reply in game · 2 models available');
  assert.ok(!okEs.includes('))') && !okEn.includes('))'));
  assert.equal(textoPistaMotorOk(1, 'es'), 'Listo para responder en el juego · 1 modelo disponible');
  assert.equal(textoPistaMotorOk(1, 'en'), 'Ready to reply in game · 1 model available');
  assert.equal(textoPistaMotorOk(0, 'es'), 'Listo para responder en el juego.');
  assert.equal(textoPistaMotorOk(0, 'en'), 'Ready to reply in game.');
  assert.equal(textoDetalleMotor('interno', 'es'), 'error interno de la app');
  assert.equal(textoDetalleMotor('t3 no está en este PC', 'en'), 'T3 Code is not on this PC');
});

test('estadoMotor cubre los 4 motores y errores de AGY y T3 en es y en', () => {
  assert.deepEqual(estadoMotor({}, est('ok', 'ok', 'ok', 'ok')), { motor: 'agy', estado: 'ok', texto: 'Motor: AGY (Antigravity)' });
  assert.deepEqual(estadoMotor({}, est('ok', 'ok', 'sin_instalar', 'ok'), 'en'), { motor: 't3', estado: 'ok', texto: 'Engine: T3 Code' });
  assert.deepEqual(estadoMotor({}, est('ok', 'ok')), { motor: 'claude', estado: 'ok', texto: 'Motor: Claude' });
  assert.deepEqual(estadoMotor({}, est('sin_sesion', 'ok'), 'en'), { motor: 'codex', estado: 'ok', texto: 'Engine: ChatGPT (Codex)' });

  const fAgy = estadoMotor({ motor: 'agy' }, est('ok', 'ok', 'sin_sesion', 'ok'), 'es');
  assert.deepEqual(fAgy, { motor: null, estado: 'sin_sesion', texto: ERRORES_AGY.es.sin_sesion });

  const fT3 = estadoMotor({ motor: 't3' }, est('ok', 'ok', 'ok', 'sin_vincular'), 'en');
  assert.deepEqual(fT3, { motor: null, estado: 'sin_vincular', texto: ERRORES_T3.en.sin_vincular });

  const sin = estadoMotor({}, est('sin_instalar', 'pago_por_uso', 'sin_sesion', 'sin_vincular'), 'es');
  assert.equal(sin.motor, null);
  assert.equal(sin.estado, 'sin_motor');
  assert.equal(sin.texto, textoSinMotorTodos(est('sin_instalar', 'pago_por_uso', 'sin_sesion', 'sin_vincular'), 'es'));
  assert.equal(textoErrorMotor('servidor_cerrado', '', 'es', 't3'), ERRORES_T3.es.servidor_cerrado);
});
