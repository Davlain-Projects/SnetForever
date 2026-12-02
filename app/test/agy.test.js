import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  resolverAgy,
  comprobar,
  preguntar,
  parsearStreamAgy,
  extraerModelos,
  extraerCatalogoModelos,
  modeloAgyDe,
  esfuerzoDe,
} from '../src/agy.mjs';
import { crearMemoria } from '../src/proceso.mjs';

const TMP = mkdtempSync(join(tmpdir(), 'snf-agy-'));
const DATOS_ANTES = process.env.SNF_DATOS;
process.env.SNF_DATOS = join(TMP, 'datos');

after(() => {
  if (DATOS_ANTES === undefined) delete process.env.SNF_DATOS;
  else process.env.SNF_DATOS = DATOS_ANTES;
  rmSync(TMP, { recursive: true, force: true });
});

const PROG = { ruta: 'C:\\bin\\agy.exe', tipo: 'exe' };
const noopDespejar = () => [];

test('resolverAgy: SNF_AGY > config.agy.ruta > donde(agy) > %LOCALAPPDATA%\\agy\\bin\\agy.exe', () => {
  assert.deepEqual(
    resolverAgy({
      config: { agy: { ruta: 'C:\\cfg\\agy.exe' } },
      env: { SNF_AGY: 'C:\\env\\agy.exe', LOCALAPPDATA: 'C:\\Local' },
      donde: () => ['C:\\where\\agy.exe'],
      existe: () => true,
    }),
    { ruta: 'C:\\env\\agy.exe', tipo: 'exe' },
  );
  assert.deepEqual(
    resolverAgy({
      config: { agy: { ruta: 'C:\\cfg\\agy.exe' } },
      env: { LOCALAPPDATA: 'C:\\Local' },
      donde: () => ['C:\\where\\agy.exe'],
      existe: () => true,
    }),
    { ruta: 'C:\\cfg\\agy.exe', tipo: 'exe' },
  );
  assert.deepEqual(
    resolverAgy({
      config: {},
      env: { LOCALAPPDATA: 'C:\\Local' },
      donde: () => ['C:\\where\\agy.exe'],
      existe: () => false,
    }),
    { ruta: 'C:\\where\\agy.exe', tipo: 'exe' },
  );
  const esperadoFallback = join('C:\\Local', 'agy', 'bin', 'agy.exe');
  assert.deepEqual(
    resolverAgy({
      config: {},
      env: { LOCALAPPDATA: 'C:\\Local' },
      donde: () => [],
      existe: (r) => r === esperadoFallback,
    }),
    { ruta: esperadoFallback, tipo: 'exe' },
  );
  assert.equal(
    resolverAgy({
      config: {},
      env: { LOCALAPPDATA: 'C:\\Local' },
      donde: () => [],
      existe: () => false,
    }),
    null,
  );
});

test('comprobar: sin programa -> sin_instalar; ok con versión y modelos; sin_sesion y desconocido', async () => {
  assert.equal((await comprobar(null)).estado, 'sin_instalar');

  const llamadas = [];
  const ok = await comprobar(PROG, {
    ejecutar: async (_c, args) => {
      llamadas.push(args);
      if (args[0] === '--version') return { codigo: 0, stdout: 'agy 1.5.20\n', stderr: '', tiempo: false, truncado: false, error: null };
      if (args[0] === 'models') return { codigo: 0, stdout: 'ID\ngemini-2.5-pro\nclaude-sonnet-4-5\n', stderr: '', tiempo: false, truncado: false, error: null };
      throw new Error('args inesperados');
    },
  });
  assert.equal(ok.estado, 'ok');
  assert.equal(ok.version, '1.5.20');
  assert.deepEqual(ok.modelos, ['gemini-2.5-pro', 'claude-sonnet-4-5']);
  assert.deepEqual(ok.catalogoModelos, [
    { id: 'gemini-2.5-pro', nombre: 'gemini-2.5-pro' },
    { id: 'claude-sonnet-4-5', nombre: 'claude-sonnet-4-5' },
  ]);
  assert.deepEqual(llamadas, [['--version'], ['models']]);

  const sinSesion = await comprobar(PROG, {
    ejecutar: async (_c, args) => (
      args[0] === '--version'
        ? { codigo: 0, stdout: '1.5.20', stderr: '', tiempo: false, truncado: false, error: null }
        : { codigo: 1, stdout: '', stderr: 'Error: Not authenticated. Please sign in first.', tiempo: false, truncado: false, error: null }
    ),
  });
  assert.equal(sinSesion.estado, 'sin_sesion');
  assert.equal(sinSesion.version, '1.5.20');

  const desc = await comprobar(PROG, {
    ejecutar: async (_c, args) => (
      args[0] === '--version'
        ? { codigo: 0, stdout: '1.5.20', stderr: '', tiempo: false, truncado: false, error: null }
        : { codigo: 2, stdout: '', stderr: 'unexpected backend crash', tiempo: false, truncado: false, error: null }
    ),
  });
  assert.equal(desc.estado, 'desconocido');
  assert.equal(desc.version, '1.5.20');
});

test('extraerModelos y parsearStreamAgy soportan result y fallback a step_update.text_delta', () => {
  assert.deepEqual(extraerModelos(JSON.stringify({ models: [{ id: 'm1' }, { name: 'm2' }] })), ['m1', 'm2']);

  const streamResult = [
    JSON.stringify({ event: 'step_update', step_type: 'thinking', text_delta: 'pensando' }),
    JSON.stringify({ event: 'step_update', step_type: 'agent_response', text_delta: 'parcial ' }),
    JSON.stringify({ event: 'result', status: 'SUCCESS', response: 'respuesta final', conversation_id: 'conv-42' }),
  ].join('\n');
  const p1 = parsearStreamAgy(streamResult);
  assert.equal(p1.resultado.status, 'SUCCESS');
  assert.equal(p1.resultado.response, 'respuesta final');
  assert.equal(p1.conversationId, 'conv-42');

  const streamDelta = [
    JSON.stringify({ event: 'step_update', step_type: 'agent_response', text_delta: 'Hola ', conversation_id: 'conv-99' }),
    JSON.stringify({ event: 'step_update', step_type: 'agent_response', text_delta: 'mundo' }),
    JSON.stringify({ event: 'result', status: 'SUCCESS', response: '' }),
  ].join('\n');
  const p2 = parsearStreamAgy(streamDelta);
  assert.equal(p2.textoDelta, 'Hola mundo');
  assert.equal(p2.conversationId, 'conv-99');
});

test('preguntar: args exactos, esfuerzo haiku/sonnet/opus, modelo opcional, stdin NDJSON y despejar trabajo', async () => {
  const capturas = [];
  let despejado = 0;
  const fakeEjecutar = async (_c, args, opts) => {
    capturas.push({ args, opts });
    return {
      codigo: 0,
      stdout: `${JSON.stringify({ event: 'result', status: 'SUCCESS', response: 'OK', conversation_id: 'c-1' })}\n`,
      stderr: '',
      tiempo: false,
      truncado: false,
      error: null,
    };
  };

  for (const [iaModelo, effortEsperado] of [['haiku', 'low'], ['sonnet', 'medium'], ['opus', 'high']]) {
    const r = await preguntar({
      programa: PROG,
      iaModelo,
      sistema: 'SYS',
      entrada: 'USR',
      nueva: true,
      pj: 'Hero-Realm',
      trabajo: TMP,
      env: { PATH: 'C:\\Windows', GEMINI_API_KEY: 'nope' },
      memoria: crearMemoria(),
      ejecutar: fakeEjecutar,
      despejar: () => { despejado++; return []; },
    });
    assert.equal(r.ok, true);
    assert.equal(r.texto, 'OK');
    assert.equal(typeof r.ms, 'number');
    const last = capturas.at(-1);
    assert.deepEqual(last.args, [
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--sandbox',
      '--disable-slash-commands',
      '--effort', effortEsperado,
    ]);
    assert.equal(last.opts.env.GEMINI_API_KEY, undefined, 'quita GEMINI_API_KEY');
    const stdinObj = JSON.parse(last.opts.entrada.trim());
    assert.deepEqual(stdinObj, { event: 'user', message: { role: 'user', content: 'SYS\n\n---\n\nUSR' } });
  }
  assert.equal(despejado, 3);

  // Con configAgy.modelos / configAgy.modelo añade --model
  await preguntar({
    programa: PROG,
    iaModelo: 'sonnet',
    sistema: 'S',
    entrada: 'E',
    configAgy: { modelo: 'fallback-mod', modelos: { sonnet: 'sonnet-custom' } },
    memoria: crearMemoria(),
    ejecutar: fakeEjecutar,
    despejar: noopDespejar,
  });
  const conMod = capturas.at(-1).args;
  assert.equal(conMod[conMod.indexOf('--model') + 1], 'sonnet-custom');
});

test('preguntar: reutiliza conversation_id por pj, limpia en nueva y reintenta una vez si reanudar falla', async () => {
  const mem = crearMemoria();
  const llamadas = [];
  const ejecutarOk = async (_c, args) => {
    llamadas.push(args);
    return {
      codigo: 0,
      stdout: `${JSON.stringify({ event: 'result', status: 'SUCCESS', response: 'R1', conversation_id: 'conv-abc' })}\n`,
      stderr: '',
      tiempo: false,
      truncado: false,
      error: null,
    };
  };

  await preguntar({ programa: PROG, sistema: 'S', entrada: '1', pj: 'PjA', memoria: mem, ejecutar: ejecutarOk, despejar: noopDespejar });
  assert.equal(mem.obtener('PjA|default'), 'conv-abc');
  assert.ok(!llamadas[0].includes('--conversation'));

  await preguntar({ programa: PROG, sistema: 'S', entrada: '2', pj: 'PjA', memoria: mem, ejecutar: ejecutarOk, despejar: noopDespejar });
  assert.equal(llamadas[1][llamadas[1].indexOf('--conversation') + 1], 'conv-abc');

  // Reanudar falla -> limpia memoria y reintenta una vez sin --conversation
  let intentos = 0;
  const retryArgs = [];
  const rRetry = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: '3',
    pj: 'PjA',
    memoria: mem,
    despejar: noopDespejar,
    ejecutar: async (_c, args) => {
      intentos++;
      retryArgs.push(args);
      if (intentos === 1) {
        return { codigo: 1, stdout: '', stderr: 'conversation not found', tiempo: false, truncado: false, error: null };
      }
      return {
        codigo: 0,
        stdout: `${JSON.stringify({ event: 'step_update', step_type: 'agent_response', text_delta: 'Recuperado', conversation_id: 'conv-new' })}\n`,
        stderr: '',
        tiempo: false,
        truncado: false,
        error: null,
      };
    },
  });
  assert.equal(rRetry.ok, true);
  assert.equal(rRetry.texto, 'Recuperado');
  assert.equal(intentos, 2);
  assert.ok(retryArgs[0].includes('--conversation'));
  assert.ok(!retryArgs[1].includes('--conversation'));
  assert.equal(mem.obtener('PjA|default'), 'conv-new');

  // nueva: true limpia memoria
  await preguntar({ programa: PROG, sistema: 'S', entrada: '4', pj: 'PjA', nueva: true, memoria: mem, ejecutar: ejecutarOk, despejar: noopDespejar });
  assert.ok(!llamadas.at(-1).includes('--conversation'));
});

test('extraerCatalogoModelos parsea líneas tabuladas, salta cabeceras/divisores y soporta JSON', () => {
  const salida = [
    'Fetching available models...',
    '',
    'ID\tNAME',
    '──────────────────────────',
    'gemini-4-neon-high\tGemini 4 Neon (High)',
    'claude-sonnet-4-6-low\tClaude Sonnet 4.6 (Low)',
    'gemini-3-pro',
  ].join('\n');
  assert.deepEqual(extraerCatalogoModelos(salida), [
    { id: 'gemini-4-neon-high', nombre: 'Gemini 4 Neon (High)' },
    { id: 'claude-sonnet-4-6-low', nombre: 'Claude Sonnet 4.6 (Low)' },
    { id: 'gemini-3-pro', nombre: 'gemini-3-pro' },
  ]);
  assert.deepEqual(extraerModelos(salida), ['gemini-4-neon-high', 'claude-sonnet-4-6-low', 'gemini-3-pro']);
  assert.deepEqual(
    extraerCatalogoModelos(JSON.stringify([{ id: 'm-1', displayName: 'Model One' }, 'm-2'])),
    [
      { id: 'm-1', nombre: 'Model One' },
      { id: 'm-2', nombre: 'm-2' },
    ],
  );
});

test('modeloAgyDe, esfuerzoDe y memoria por modelo: slugs directos, sufijos y conversación fresca al cambiar de modelo', async () => {
  assert.equal(modeloAgyDe({ modelo: 'fallback-mod' }, 'gemini-4-neon-high'), 'gemini-4-neon-high');
  assert.equal(esfuerzoDe('gemini-4-neon-low'), 'low');
  assert.equal(esfuerzoDe('gemini-4-neon-medium'), 'medium');
  assert.equal(esfuerzoDe('gemini-4-neon-high'), 'high');
  assert.equal(esfuerzoDe('gemini-4-neon-xhigh'), 'xhigh');
  assert.equal(esfuerzoDe('gemini-4-neon'), 'medium');

  assert.equal(modeloAgyDe({ modelo: 'gemini-4-neon-xhigh' }, 'auto'), 'gemini-4-neon-xhigh');
  assert.equal(esfuerzoDe('auto', 'gemini-4-neon-xhigh'), 'xhigh');
  assert.equal(esfuerzoDe('defecto', 'gemini-4-neon'), 'medium');
  assert.equal(esfuerzoDe('auto', null), 'medium');

  const mem = crearMemoria();
  const llamadas = [];
  let seq = 0;
  const fakeEjecutar = async (_c, args) => {
    llamadas.push(args);
    seq++;
    return {
      codigo: 0,
      stdout: `${JSON.stringify({ event: 'result', status: 'SUCCESS', response: `R${seq}`, conversation_id: `conv-${seq}` })}\n`,
      stderr: '',
      tiempo: false,
      truncado: false,
      error: null,
    };
  };

  await preguntar({ programa: PROG, iaModelo: 'gemini-4-neon-high', sistema: 'S', entrada: '1', pj: 'Hero', memoria: mem, ejecutar: fakeEjecutar, despejar: noopDespejar });
  assert.equal(llamadas[0][llamadas[0].indexOf('--model') + 1], 'gemini-4-neon-high');
  assert.equal(llamadas[0][llamadas[0].indexOf('--effort') + 1], 'high');
  assert.ok(!llamadas[0].includes('--conversation'));

  // Mismo modelo -> reutiliza conversación
  await preguntar({ programa: PROG, iaModelo: 'gemini-4-neon-high', sistema: 'S', entrada: '2', pj: 'Hero', memoria: mem, ejecutar: fakeEjecutar, despejar: noopDespejar });
  assert.equal(llamadas[1][llamadas[1].indexOf('--conversation') + 1], 'conv-1');

  // Cambio de modelo -> conversación nueva sin --conversation
  await preguntar({ programa: PROG, iaModelo: 'claude-opus-4-6-xhigh', sistema: 'S', entrada: '3', pj: 'Hero', memoria: mem, ejecutar: fakeEjecutar, despejar: noopDespejar });
  assert.equal(llamadas[2][llamadas[2].indexOf('--model') + 1], 'claude-opus-4-6-xhigh');
  assert.equal(llamadas[2][llamadas[2].indexOf('--effort') + 1], 'xhigh');
  assert.ok(!llamadas[2].includes('--conversation'));
  assert.equal(mem.obtener('Hero|gemini-4-neon-high'), 'conv-2');
  assert.equal(mem.obtener('Hero|claude-opus-4-6-xhigh'), 'conv-3');
});

test('preguntar: clasifica tiempo, sin_sesion, limite y fallo', async () => {
  const casos = [
    [{ codigo: null, stdout: '', stderr: '', tiempo: true, truncado: false, error: null }, 'tiempo'],
    [{ codigo: 1, stdout: '', stderr: '401 Unauthorized: sign in required', tiempo: false, truncado: false, error: null }, 'sin_sesion'],
    [{ codigo: 1, stdout: '', stderr: '429 rate limit quota exceeded', tiempo: false, truncado: false, error: null }, 'limite'],
    [{ codigo: 1, stdout: '', stderr: 'boom', tiempo: false, truncado: false, error: null }, 'fallo'],
  ];
  for (const [resp, tipoEsperado] of casos) {
    const r = await preguntar({
      programa: PROG,
      sistema: 'S',
      entrada: 'E',
      memoria: crearMemoria(),
      despejar: noopDespejar,
      ejecutar: async () => resp,
    });
    assert.equal(r.ok, false);
    assert.equal(r.tipo, tipoEsperado);
  }
});
