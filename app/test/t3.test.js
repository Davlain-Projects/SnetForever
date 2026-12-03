import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolverT3, vincularProyecto, comprobar, preguntar, leerSuscripcionesT3 } from '../src/t3.mjs';
import { crearMemoria } from '../src/proceso.mjs';

const TMP = mkdtempSync(join(tmpdir(), 'snf-t3-'));
const ENV_AISLADO = { USERPROFILE: TMP, HOME: TMP };
const DATOS_ANTES = process.env.SNF_DATOS;
process.env.SNF_DATOS = join(TMP, 'datos');

after(() => {
  if (DATOS_ANTES === undefined) delete process.env.SNF_DATOS;
  else process.env.SNF_DATOS = DATOS_ANTES;
  rmSync(TMP, { recursive: true, force: true });
});

const PROG = { ruta: 'C:\\Users\\u\\.t3\\bin\\t3.cmd', tipo: 'cmd' };
const noopDespejar = () => [];

test('resolverT3: SNF_T3 > config.t3.ruta > donde(t3) > ~/.t3/bin/t3.cmd > Programs/T3 Code', () => {
  assert.deepEqual(
    resolverT3({
      config: { t3: { ruta: 'C:\\cfg\\t3.cmd' } },
      env: { SNF_T3: 'C:\\env\\t3.cmd', USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' },
      donde: () => ['C:\\where\\t3.cmd'],
      existe: () => true,
    }),
    { ruta: 'C:\\env\\t3.cmd', tipo: 'cmd' },
  );
  assert.deepEqual(
    resolverT3({
      config: { t3: { ruta: 'C:\\cfg\\t3.cmd' } },
      env: { USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' },
      donde: () => ['C:\\where\\t3.cmd'],
      existe: () => true,
    }),
    { ruta: 'C:\\cfg\\t3.cmd', tipo: 'cmd' },
  );
  const fb1 = join('C:\\Users\\u', '.t3', 'bin', 't3.cmd');
  const fb2 = join('C:\\Local', 'Programs', 'T3 Code', 'resources', 'bin', 't3.cmd');
  assert.deepEqual(
    resolverT3({
      config: {},
      env: { USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' },
      donde: () => [],
      existe: (r) => r === fb1,
    }),
    { ruta: fb1, tipo: 'cmd' },
  );
  assert.deepEqual(
    resolverT3({
      config: {},
      env: { USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' },
      donde: () => [],
      existe: (r) => r === fb2,
    }),
    { ruta: fb2, tipo: 'cmd' },
  );
  assert.equal(
    resolverT3({
      config: {},
      env: { USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' },
      donde: () => [],
      existe: () => false,
    }),
    null,
  );
});

test('vincularProyecto ejecuta project add con --base-dir opcional y clasifica servidor_cerrado', async () => {
  const llamadas = [];
  const ok = await vincularProyecto({
    programa: PROG,
    configT3: { baseDir: 'C:\\t3-base', proyecto: 'C:\\ws' },
    trabajo: TMP,
    ejecutar: async (_c, args) => {
      llamadas.push(args);
      return { codigo: 0, stdout: 'Linked SnetForever\n', stderr: '', tiempo: false, truncado: false, error: null };
    },
  });
  assert.deepEqual(ok, { ok: true, proyecto: 'C:\\ws', salida: 'Linked SnetForever' });
  assert.deepEqual(llamadas[0], ['project', 'add', '--base-dir', 'C:\\t3-base', '--title', 'SnetForever', 'C:\\ws']);

  const cerrado = await vincularProyecto({
    programa: PROG,
    trabajo: TMP,
    ejecutar: async (_c, args) => {
      llamadas.push(args);
      return { codigo: 1, stdout: '', stderr: 'No running T3 Code server. Start T3 Code first.', tiempo: false, truncado: false, error: null };
    },
  });
  assert.equal(cerrado.ok, false);
  assert.equal(cerrado.tipo, 'servidor_cerrado');
  assert.deepEqual(llamadas[1], ['project', 'add', '--title', 'SnetForever', TMP]);
});

test('comprobar: ok, auto-vincula una vez en trabajo por defecto (incl. mensaje real), sin_vincular en proyecto propio y servidor cerrado', async () => {
  assert.equal((await comprobar(null)).estado, 'sin_instalar');

  const ok = await comprobar(PROG, {
    trabajo: TMP,
    env: ENV_AISLADO,
    ejecutar: async (_c, args) => (
      args[0] === '--version'
        ? { codigo: 0, stdout: 't3 0.1.14\n', stderr: '', tiempo: false, truncado: false, error: null }
        : { codigo: 0, stdout: '[]\n', stderr: '', tiempo: false, truncado: false, error: null }
    ),
  });
  assert.deepEqual(ok, { estado: 'ok', version: '0.1.14', vinculado: true, suscripciones: [], catalogoModelos: [], modelos: [] });

  // Proyecto por defecto no vinculado con error real de T3 CLI v0.1.14 -> auto-intenta project add UNA vez y devuelve ok
  const sec = [];
  const autoLink = await comprobar(PROG, {
    trabajo: TMP,
    env: ENV_AISLADO,
    configT3: { baseDir: '~/.t3' },
    ejecutar: async (_c, args) => {
      sec.push(args);
      if (args[0] === '--version') return { codigo: 0, stdout: '0.1.14', stderr: '', tiempo: false, truncado: false, error: null };
      if (args[0] === 'thread') return { codigo: 1, stdout: '', stderr: "No T3 Code project matches 'C:\\\\work'", tiempo: false, truncado: false, error: null };
      if (args[0] === 'project') return { codigo: 0, stdout: 'added', stderr: '', tiempo: false, truncado: false, error: null };
      throw new Error('inesperado');
    },
  });
  assert.deepEqual(autoLink, { estado: 'ok', version: '0.1.14', vinculado: true, suscripciones: [], catalogoModelos: [], modelos: [] });
  assert.equal(sec.filter((a) => a[0] === 'project').length, 1);
  // Expande ~/ en --base-dir
  const baseIdx = sec[1].indexOf('--base-dir');
  assert.equal(sec[1][baseIdx + 1], join(TMP, '.t3'));

  // Proyecto explícito no vinculado -> NO auto-vincula, devuelve sin_vincular
  const secCustom = [];
  const customSinVinc = await comprobar(PROG, {
    configT3: { proyecto: 'C:\\mi-proyecto' },
    trabajo: TMP,
    env: ENV_AISLADO,
    ejecutar: async (_c, args) => {
      secCustom.push(args);
      if (args[0] === '--version') return { codigo: 0, stdout: '0.1.14', stderr: '', tiempo: false, truncado: false, error: null };
      return { codigo: 1, stdout: '', stderr: 'ProjectNotFound', tiempo: false, truncado: false, error: null };
    },
  });
  assert.equal(customSinVinc.estado, 'sin_vincular');
  assert.equal(secCustom.filter((a) => a[0] === 'project').length, 0);

  // Servidor cerrado -> sin_sesion + servidorCerrado: true
  const srvCerrado = await comprobar(PROG, {
    trabajo: TMP,
    env: ENV_AISLADO,
    ejecutar: async (_c, args) => (
      args[0] === '--version'
        ? { codigo: 0, stdout: '0.1.14', stderr: '', tiempo: false, truncado: false, error: null }
        : { codigo: 1, stdout: '', stderr: 'No running T3 Code server found. Start T3 Code.', tiempo: false, truncado: false, error: null }
    ),
  });
  assert.equal(srvCerrado.estado, 'sin_sesion');
  assert.equal(srvCerrado.servidorCerrado, true);
  assert.equal(srvCerrado.version, '0.1.14');
});

test('preguntar: thread start con provider+model, thread send en seguimiento, fallback si hilo borrado y nuevo hilo al cambiar modelo', async () => {
  const mem = crearMemoria();
  const llamadas = [];
  let despejado = 0;

  // Primer turno: solo proveedor sin modelo y sin caché -> NO pasa --provider ni --model
  const r1 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'UNO',
    pj: 'Pj1',
    trabajo: TMP,
    env: ENV_AISLADO,
    configT3: { baseDir: 'C:\\b', proveedor: 'anthropic', modelo: '' },
    memoria: mem,
    despejar: () => { despejado++; return []; },
    ejecutar: async (_c, args, opts) => {
      llamadas.push({ args, entrada: opts.entrada });
      return {
        codigo: 0,
        stdout: JSON.stringify({ threadId: 'th-1', runId: 'run-1', status: 'completed', reply: 'Hola 1' }),
        stderr: '',
        tiempo: false,
        truncado: false,
        error: null,
      };
    },
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.texto, 'Hola 1');
  assert.equal(despejado, 1);
  assert.equal(mem.obtener('Pj1|/'), 'th-1');
  assert.deepEqual(llamadas[0].args, ['thread', 'start', '--wait', '--json', '--base-dir', 'C:\\b', '--title', 'SnetForever', TMP, '-']);
  assert.equal(llamadas[0].entrada, 'SYS\n\n---\n\nUNO');

  // Segundo turno (!nueva, mismo modelo): usa thread send con th-1
  const r2 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'DOS',
    pj: 'Pj1',
    trabajo: TMP,
    env: ENV_AISLADO,
    configT3: { baseDir: 'C:\\b' },
    memoria: mem,
    despejar: noopDespejar,
    ejecutar: async (_c, args, opts) => {
      llamadas.push({ args, entrada: opts.entrada });
      return {
        codigo: 0,
        stdout: JSON.stringify({ threadId: 'th-1', runId: 'run-2', status: 'completed', reply: 'Hola 2' }),
        stderr: '',
        tiempo: false,
        truncado: false,
        error: null,
      };
    },
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.texto, 'Hola 2');
  assert.deepEqual(llamadas[1].args, ['thread', 'send', '--wait', '--json', '--base-dir', 'C:\\b', 'th-1', '-']);

  // Tercer turno (mismo modelo /): thread send falla porque el hilo desapareció -> cae a thread start
  let n = 0;
  const fallbackArgs = [];
  const r3 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'TRES',
    pj: 'Pj1',
    trabajo: TMP,
    env: ENV_AISLADO,
    memoria: mem,
    despejar: noopDespejar,
    ejecutar: async (_c, args) => {
      n++;
      fallbackArgs.push(args);
      if (n === 1) {
        return { codigo: 1, stdout: '', stderr: 'ThreadNotFound: unknown thread th-1', tiempo: false, truncado: false, error: null };
      }
      return {
        codigo: 0,
        stdout: JSON.stringify({ threadId: 'th-2', runId: 'run-3', status: 'completed', reply: 'Hola 3' }),
        stderr: '',
        tiempo: false,
        truncado: false,
        error: null,
      };
    },
  });
  assert.equal(r3.ok, true);
  assert.equal(r3.texto, 'Hola 3');
  assert.equal(n, 2);
  assert.deepEqual(fallbackArgs[0], ['thread', 'send', '--wait', '--json', 'th-1', '-']);
  assert.deepEqual(fallbackArgs[1], ['thread', 'start', '--wait', '--json', '--title', 'SnetForever', TMP, '-']);
  assert.equal(mem.obtener('Pj1|/'), 'th-2');

  // Cambio de modelo/suscripción via iaModelo -> arranca hilo nuevo inmediatamente con --provider y --model
  const switchArgs = [];
  const r4 = await preguntar({
    programa: PROG,
    iaModelo: 'claudeAgent/claude-opus-5-5',
    sistema: 'SYS',
    entrada: 'CUATRO',
    pj: 'Pj1',
    trabajo: TMP,
    env: ENV_AISLADO,
    memoria: mem,
    despejar: noopDespejar,
    ejecutar: async (_c, args) => {
      switchArgs.push(args);
      return {
        codigo: 0,
        stdout: JSON.stringify({ threadId: 'th-claude', runId: 'run-4', status: 'completed', reply: 'Hola Claude' }),
        stderr: '',
        tiempo: false,
        truncado: false,
        error: null,
      };
    },
  });
  assert.equal(r4.ok, true);
  assert.deepEqual(switchArgs[0], [
    'thread', 'start', '--wait', '--json', '--title', 'SnetForever',
    '--provider', 'claudeAgent', '--model', 'claude-opus-5-5', TMP, '-',
  ]);
  assert.equal(mem.obtener('Pj1|claudeAgent/claude-opus-5-5'), 'th-claude');
  assert.equal(mem.obtener('Pj1|/'), 'th-2');
});

test('preguntar: nueva limpia memoria y clasifica errores de T3', async () => {
  const mem = crearMemoria();
  mem.guardar('Pj1|/', 'th-viejo');
  const vistos = [];
  const r = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: 'E',
    nueva: true,
    pj: 'Pj1',
    trabajo: TMP,
    env: ENV_AISLADO,
    memoria: mem,
    despejar: noopDespejar,
    ejecutar: async (_c, args) => {
      vistos.push(args);
      return { codigo: 1, stdout: '', stderr: 'No running T3 Code server', tiempo: false, truncado: false, error: null };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.tipo, 'sin_sesion');
  assert.equal(vistos[0][1], 'start');
  assert.equal(mem.obtener('Pj1|/'), null);

  const lim = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: 'E',
    trabajo: TMP,
    env: ENV_AISLADO,
    memoria: crearMemoria(),
    despejar: noopDespejar,
    ejecutar: async () => ({
      codigo: 0,
      stdout: JSON.stringify({ threadId: 'th-x', runId: 'r-x', status: 'failed', error: '429 rate limit exceeded' }),
      stderr: '',
      tiempo: false,
      truncado: false,
      error: null,
    }),
  });
  assert.equal(lim.ok, false);
  assert.equal(lim.tipo, 'limite');
});

test('leerSuscripcionesT3 descubre cachés habilitados, filtra hidden/legacy salvo default/custom/favorites, y soporta fallback y resolución por proveedor', async () => {
  const homeFalso = join(TMP, 'home-t3');
  const t3Dir = join(homeFalso, '.t3');
  mkdirSync(join(t3Dir, 'caches', 'subdir.json'), { recursive: true });
  mkdirSync(join(t3Dir, 'userdata'), { recursive: true });
  writeFileSync(join(t3Dir, 'caches', 'roto.json'), '{no json');
  writeFileSync(join(t3Dir, 'caches', 'nota.txt'), 'ignorar');
  writeFileSync(join(t3Dir, 'userdata', 'settings.json'), JSON.stringify({
    providerInstances: {
      antigravity: { enabled: true },
      claudeAgent: { enabled: true },
      disabledInSettings: { enabled: false },
    },
    providerModelPreferences: {
      claudeAgent: { hiddenModels: ['claude-hidden'] },
    },
    favorites: ['claudeAgent/claude-legacy-fav'],
  }));
  writeFileSync(join(t3Dir, 'userdata', 'model-manifest.json'), JSON.stringify({
    providers: {
      claudeAgent: {
        models: [
          { slug: 'claude-legacy-drop', status: 'legacy' },
          { slug: 'claude-legacy-fav', status: 'legacy' },
          { slug: 'claude-legacy-default', status: 'legacy' },
        ],
      },
    },
  }));
  writeFileSync(join(t3Dir, 'caches', 'antigravity.json'), JSON.stringify({
    instanceId: 'antigravity',
    displayName: 'Antigravity',
    driver: 'antigravity',
    enabled: true,
    status: 'ready',
    auth: { label: 'OAuth' },
    models: [
      { slug: 'gemini-4-neon', name: 'Gemini 4 Neon', isDefault: true },
      { slug: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
    ],
  }));
  writeFileSync(join(t3Dir, 'caches', 'claude.json'), JSON.stringify({
    instanceId: 'claudeAgent',
    displayName: 'Claude',
    driver: 'claudeAgent',
    enabled: true,
    status: 'ready',
    auth: { status: 'authenticated' },
    models: [
      { slug: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
      { slug: 'claude-hidden', name: 'Hidden' },
      { slug: 'claude-legacy-drop', name: 'Old Dropped' },
      { slug: 'claude-legacy-fav', name: 'Old Favorite' },
      { slug: 'claude-legacy-default', name: 'Old Default', isDefault: true },
      { slug: 'claude-custom', name: 'My Custom', isCustom: true },
    ],
  }));
  writeFileSync(join(t3Dir, 'caches', 'disabled-settings.json'), JSON.stringify({
    instanceId: 'disabledInSettings',
    driver: 'openai',
    enabled: true,
    status: 'ready',
    models: [{ slug: 'gpt-5', name: 'GPT-5' }],
  }));
  writeFileSync(join(t3Dir, 'caches', 'not-ready.json'), JSON.stringify({
    instanceId: 'codex',
    driver: 'codex',
    enabled: true,
    status: 'unauthenticated',
    models: [{ slug: 'o4-mini', name: 'o4-mini' }],
  }));

  const envT3 = { USERPROFILE: homeFalso, HOME: homeFalso };
  const desc = leerSuscripcionesT3({ configT3: { baseDir: '~/.t3' }, env: envT3 });
  assert.equal(desc.baseDir, t3Dir);
  assert.deepEqual(desc.suscripciones.map((s) => s.id), ['antigravity', 'claudeAgent']);
  assert.equal(desc.suscripciones[0].auth, 'OAuth');
  assert.deepEqual(desc.suscripciones[1].modelos.map((m) => m.id), [
    'claude-opus-5-5',
    'claude-legacy-fav',
    'claude-legacy-default',
    'claude-custom',
  ]);
  assert.equal(desc.catalogoModelos[0].id, 'antigravity/gemini-4-neon');
  assert.equal(desc.catalogoModelos[0].nombre, 'Antigravity · Gemini 4 Neon');

  // Solo configT3.proveedor sin modelo -> resuelve modelo por defecto de esa suscripción
  const argsCapt = [];
  const r = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: 'E',
    pj: 'Hero',
    trabajo: TMP,
    env: envT3,
    configT3: { baseDir: '~\\.t3', proveedor: 'antigravity', modelo: '' },
    memoria: crearMemoria(),
    despejar: noopDespejar,
    ejecutar: async (_c, args) => {
      argsCapt.push(args);
      return { codigo: 0, stdout: JSON.stringify({ threadId: 'th-a', status: 'completed', reply: 'OK' }), stderr: '', tiempo: false, truncado: false, error: null };
    },
  });
  assert.equal(r.ok, true);
  assert.equal(argsCapt[0][argsCapt[0].indexOf('--provider') + 1], 'antigravity');
  assert.equal(argsCapt[0][argsCapt[0].indexOf('--model') + 1], 'gemini-4-neon');

  // Fallback sin caches/: deriva de settings.json + model-manifest.json currentModels
  const fbDir = join(TMP, 't3-fallback');
  mkdirSync(join(fbDir, 'userdata'), { recursive: true });
  writeFileSync(join(fbDir, 'userdata', 'settings.json'), JSON.stringify({
    providerInstances: {
      claudeAgent: { enabled: true, driver: 'claudeAgent', displayName: 'Claude' },
      offProv: { enabled: false, driver: 'openai', displayName: 'Off' },
    },
  }));
  writeFileSync(join(fbDir, 'userdata', 'model-manifest.json'), JSON.stringify({
    providers: {
      claudeAgent: {
        currentModels: [{ slug: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', isDefault: true }],
      },
    },
  }));
  const fb = leerSuscripcionesT3({ configT3: { baseDir: fbDir }, env: envT3 });
  assert.deepEqual(fb.suscripciones.map((s) => s.id), ['claudeAgent']);
  assert.deepEqual(fb.catalogoModelos.map((m) => ({ id: m.id, nombre: m.nombre })), [
    { id: 'claudeAgent/claude-sonnet-5-5', nombre: 'Claude · Claude Sonnet 5.5' },
  ]);
});
