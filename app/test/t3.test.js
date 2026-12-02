import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolverT3, vincularProyecto, comprobar, preguntar } from '../src/t3.mjs';
import { crearMemoria } from '../src/proceso.mjs';

const TMP = mkdtempSync(join(tmpdir(), 'snf-t3-'));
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

test('comprobar: ok, auto-vincula una vez en trabajo por defecto, sin_vincular en proyecto propio y servidor cerrado', async () => {
  assert.equal((await comprobar(null)).estado, 'sin_instalar');

  const ok = await comprobar(PROG, {
    trabajo: TMP,
    ejecutar: async (_c, args) => (
      args[0] === '--version'
        ? { codigo: 0, stdout: 't3 0.1.14\n', stderr: '', tiempo: false, truncado: false, error: null }
        : { codigo: 0, stdout: '[]\n', stderr: '', tiempo: false, truncado: false, error: null }
    ),
  });
  assert.deepEqual(ok, { estado: 'ok', version: '0.1.14', vinculado: true });

  // Proyecto por defecto no vinculado -> auto-intenta project add UNA vez y devuelve ok
  const sec = [];
  const autoLink = await comprobar(PROG, {
    trabajo: TMP,
    ejecutar: async (_c, args) => {
      sec.push(args);
      if (args[0] === '--version') return { codigo: 0, stdout: '0.1.14', stderr: '', tiempo: false, truncado: false, error: null };
      if (args[0] === 'thread') return { codigo: 1, stdout: '', stderr: 'ThreadProjectNotFoundError: not a project', tiempo: false, truncado: false, error: null };
      if (args[0] === 'project') return { codigo: 0, stdout: 'added', stderr: '', tiempo: false, truncado: false, error: null };
      throw new Error('inesperado');
    },
  });
  assert.deepEqual(autoLink, { estado: 'ok', version: '0.1.14', vinculado: true });
  assert.equal(sec.filter((a) => a[0] === 'project').length, 1);

  // Proyecto explícito no vinculado -> NO auto-vincula, devuelve sin_vincular
  const secCustom = [];
  const customSinVinc = await comprobar(PROG, {
    configT3: { proyecto: 'C:\\mi-proyecto' },
    trabajo: TMP,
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

test('preguntar: thread start con provider+model solo si ambos presentes, thread send en seguimiento y fallback si hilo borrado', async () => {
  const mem = crearMemoria();
  const llamadas = [];
  let despejado = 0;

  // Primer turno: solo proveedor sin modelo -> NO pasa --provider ni --model
  const r1 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'UNO',
    pj: 'Pj1',
    trabajo: TMP,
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
  assert.equal(mem.obtener('Pj1'), 'th-1');
  assert.deepEqual(llamadas[0].args, ['thread', 'start', '--wait', '--json', '--base-dir', 'C:\\b', '--title', 'SnetForever', TMP, '-']);
  assert.equal(llamadas[0].entrada, 'SYS\n\n---\n\nUNO');

  // Segundo turno (!nueva): usa thread send con th-1
  const r2 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'DOS',
    pj: 'Pj1',
    trabajo: TMP,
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

  // Tercer turno: thread send falla porque el hilo desapareció -> cae a thread start con --provider y --model
  let n = 0;
  const fallbackArgs = [];
  const r3 = await preguntar({
    programa: PROG,
    sistema: 'SYS',
    entrada: 'TRES',
    pj: 'Pj1',
    trabajo: TMP,
    configT3: { proveedor: 'codex', modelo: 'gpt-5' },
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
  assert.deepEqual(fallbackArgs[1], ['thread', 'start', '--wait', '--json', '--title', 'SnetForever', '--provider', 'codex', '--model', 'gpt-5', TMP, '-']);
  assert.equal(mem.obtener('Pj1'), 'th-2');
});

test('preguntar: nueva limpia memoria y clasifica errores de T3', async () => {
  const mem = crearMemoria();
  mem.guardar('Pj1', 'th-viejo');
  const vistos = [];
  const r = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: 'E',
    nueva: true,
    pj: 'Pj1',
    trabajo: TMP,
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
  assert.equal(mem.obtener('Pj1'), null);

  const lim = await preguntar({
    programa: PROG,
    sistema: 'S',
    entrada: 'E',
    trabajo: TMP,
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
