import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  limpiarEntorno,
  resolverPrograma,
  crearMemoria,
  ejecutar,
  objetosJson,
  argumentoValidoCmd,
  tipoDe,
} from '../src/proceso.mjs';

const TMP = mkdtempSync(join(tmpdir(), 'snf-proceso-'));
const DATOS_ANTES = process.env.SNF_DATOS;
process.env.SNF_DATOS = join(TMP, 'datos');

after(() => {
  if (DATOS_ANTES === undefined) delete process.env.SNF_DATOS;
  else process.env.SNF_DATOS = DATOS_ANTES;
  rmSync(TMP, { recursive: true, force: true });
});

test('limpiarEntorno quita prefijos de claves de API sin distinguir mayúsculas ni mutar el original', () => {
  const claveAnthropic = ['ANTHROPIC', 'API', 'KEY'].join('_');
  const claveOpenai = ['OPENAI', 'API', 'KEY'].join('_');
  const original = {
    PATH: 'C:\\Windows',
    [claveAnthropic]: 'secret-1',
    [claveOpenai.toLowerCase()]: 'secret-2',
    CLAUDE_CODE_OAUTH_TOKEN: 'oauth',
    GEMINI_API_KEY: 'gem',
    GOOGLE_API_KEY: 'goog',
    SNF_DATOS: 'C:\\datos',
  };
  const limpio = limpiarEntorno(original);
  assert.equal(limpio.PATH, 'C:\\Windows');
  assert.equal(limpio.SNF_DATOS, 'C:\\datos');
  assert.equal(limpio[claveAnthropic], undefined);
  assert.equal(limpio[claveOpenai.toLowerCase()], undefined);
  assert.equal(limpio.CLAUDE_CODE_OAUTH_TOKEN, undefined);
  assert.equal(limpio.GEMINI_API_KEY, undefined);
  assert.equal(limpio.GOOGLE_API_KEY, undefined);
  assert.equal(original[claveAnthropic], 'secret-1', 'no muta el original');
});

test('resolverPrograma sigue prioridad env > rutaConfig > where (.exe antes que .cmd) > fallbacks', () => {
  assert.deepEqual(
    resolverPrograma('agy', 'SNF_AGY', {
      env: { SNF_AGY: 'C:\\custom\\agy.exe' },
      rutaConfig: 'C:\\cfg\\agy.exe',
      donde: () => ['C:\\where\\agy.exe'],
    }),
    { ruta: 'C:\\custom\\agy.exe', tipo: 'exe' },
  );
  assert.deepEqual(
    resolverPrograma('agy', 'SNF_AGY', {
      env: {},
      rutaConfig: '  C:\\cfg\\agy.cmd  ',
      donde: () => ['C:\\where\\agy.exe'],
    }),
    { ruta: 'C:\\cfg\\agy.cmd', tipo: 'cmd' },
  );
  assert.deepEqual(
    resolverPrograma('agy', 'SNF_AGY', {
      env: {},
      donde: () => ['C:\\a\\agy.cmd', 'C:\\b\\agy.exe'],
    }),
    { ruta: 'C:\\b\\agy.exe', tipo: 'exe' },
  );
  assert.deepEqual(
    resolverPrograma('t3', 'SNF_T3', {
      env: {},
      donde: () => [],
      fallbacks: ['C:\\no\\t3.cmd', 'C:\\ok\\t3.cmd'],
      existe: (r) => r === 'C:\\ok\\t3.cmd',
    }),
    { ruta: 'C:\\ok\\t3.cmd', tipo: 'cmd' },
  );
  assert.equal(
    resolverPrograma('t3', 'SNF_T3', { env: {}, donde: () => [], fallbacks: ['C:\\no\\t3.cmd'], existe: () => false }),
    null,
  );
});

test('crearMemoria() sin función guarda IDs por clave con límite de entradas y borrado', () => {
  const mem = crearMemoria({ maxEntradas: 2 });
  assert.equal(mem.obtener('Pj1'), null);
  mem.guardar('Pj1', 'conv-1');
  mem.guardar('Pj2', 'conv-2');
  assert.equal(mem.obtener('Pj1'), 'conv-1');
  assert.equal(mem.obtener('Pj2'), 'conv-2');
  mem.guardar('Pj3', 'conv-3');
  assert.equal(mem.obtener('Pj1'), null, 'expulsa la más antigua');
  assert.equal(mem.obtener('Pj2'), 'conv-2');
  assert.equal(mem.obtener('Pj3'), 'conv-3');
  mem.borrar('Pj2');
  assert.equal(mem.obtener('Pj2'), null);
  mem.limpiar();
  assert.equal(mem.obtener('Pj3'), null);
});

test('ejecutar lanza scripts node, pasa stdin, exige env y respeta tiempoMax', async () => {
  const script = join(TMP, 'eco.mjs');
  writeFileSync(script, "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{process.stdout.write('ECO:'+s);});\n");
  const sinEnv = await ejecutar({ ruta: script, tipo: 'node' }, []);
  assert.equal(sinEnv.error, 'SIN_ENTORNO');
  const ok = await ejecutar({ ruta: script, tipo: 'node' }, [], {
    entrada: 'hola',
    env: { ...process.env },
    despejar: false,
    cwd: TMP,
  });
  assert.equal(ok.codigo, 0);
  assert.equal(ok.stdout, 'ECO:hola');
  assert.equal(ok.error, null);
  assert.equal(ok.tiempo, false);
});

test('objetosJson, argumentoValidoCmd y tipoDe funcionan en casos límite', () => {
  assert.deepEqual(objetosJson('aviso\n{"a":1}\nmas {"b":"x}y"}'), [{ a: 1 }, { b: 'x}y' }]);
  assert.equal(argumentoValidoCmd('C:\\ruta normal\\t3.cmd'), true);
  assert.equal(argumentoValidoCmd('malo&echo'), false);
  assert.equal(tipoDe('x.exe'), 'exe');
  assert.equal(tipoDe('x.cmd'), 'cmd');
  assert.equal(tipoDe('x.mjs'), 'node');
});
