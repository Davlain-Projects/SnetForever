// Motor T3 Code (`t3` / `t3.cmd`). Conecta con el servidor local de T3 Code exclusivamente a través de proceso.mjs
// (sin lanzar procesos directamente ni usar red propia). Mantiene un `threadId` por personaje en memoria, soporta vinculación
// de proyecto (`vincularProyecto`) y despeja la carpeta de trabajo antes de cada turno.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { log } from './registro.mjs';
import { carpetaTrabajo, despejarTrabajo } from './rutas.mjs';
import {
  resolverPrograma,
  dondeWindows,
  tipoDe,
  ejecutar as ejecutarPrograma,
  crearMemoria,
  objetosJson,
  limpiarEntorno,
} from './proceso.mjs';

export const TIEMPO_T3 = 360_000;
const ERROR_SERVIDOR = /no running t3 code server|start t3 code|econnrefused|server.*not running|cannot connect.*t3/i;
const ERROR_SIN_PROYECTO = /not a project|ProjectNotFound|ThreadProjectNotFoundError/i;
const ERROR_HILO_PERDIDO = /thread.*not found|ThreadNotFound|unknown thread|no such thread/i;
const ERROR_SESION = /not logged in|unauthorized|401|authentication|sign in|login required/i;
const ERROR_LIMITE = /quota|rate limit|usage limit|limit reached|too many requests|overloaded|429/i;
const ERRORES_ARRANQUE: Record<string, [string, string]> = {
  ENOENT: ['sin_instalar', 't3 no está en este PC'],
  TIEMPO: ['tiempo', 'tiempo agotado'],
  ARG_NO_VALIDO: ['fallo', 'la ruta de T3 Code o de los datos tiene caracteres no admitidos (& ! % ^ …)'],
  TRABAJO: ['fallo', 'la carpeta de trabajo no es de SnetForever'],
  DATOS: ['fallo', 'carpeta de datos no válida'],
};

const memoriaDefecto = crearMemoria();
const corto = (t: any) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

function normalizarPrograma(programa: any) {
  if (!programa) return null;
  if (typeof programa === 'string') {
    const r = programa.trim();
    return r ? { ruta: r, tipo: tipoDe(r) } : null;
  }
  if (typeof programa === 'object' && typeof programa.ruta === 'string' && programa.ruta.trim()) {
    const r = programa.ruta.trim();
    return { ruta: r, tipo: programa.tipo || tipoDe(r) };
  }
  return null;
}

function memObtener(mem: any, clave: string) {
  if (!mem || !clave) return null;
  if (mem instanceof Map) return mem.get(clave) ?? null;
  return typeof mem.obtener === 'function' ? mem.obtener(clave) : null;
}

function memGuardar(mem: any, clave: string, valor: string) {
  if (!mem || !clave || !valor) return;
  if (mem instanceof Map) mem.set(clave, valor);
  else if (typeof mem.guardar === 'function') mem.guardar(clave, valor);
}

function memBorrar(mem: any, clave: string) {
  if (!mem || !clave) return;
  if (mem instanceof Map) mem.delete(clave);
  else if (typeof mem.borrar === 'function') mem.borrar(clave);
}

export function entorno(env = process.env) {
  return limpiarEntorno(env);
}

function argsBaseDir(configT3: any): string[] {
  const baseDir = typeof configT3?.baseDir === 'string' ? configT3.baseDir.trim() : '';
  return baseDir ? ['--base-dir', baseDir] : [];
}

function objetivoProyecto(configT3: any, trabajo: any, env: any): { proyecto: string; esDefecto: boolean } {
  const configurado = typeof configT3?.proyecto === 'string' ? configT3.proyecto.trim() : '';
  if (configurado) return { proyecto: configurado, esDefecto: false };
  const t = typeof trabajo === 'string' && trabajo.trim() ? trabajo.trim() : carpetaTrabajo(env);
  return { proyecto: t, esDefecto: true };
}

function parsearJsonT3(stdout: any) {
  const texto = String(stdout ?? '').trim();
  if (!texto) return null;
  try {
    const o = JSON.parse(texto);
    if (o && typeof o === 'object' && !Array.isArray(o)) return o;
  } catch {
    // buscar objeto JSON dentro de salida mixta
  }
  const lista = objetosJson(texto);
  return lista.length > 0 ? lista[lista.length - 1] : null;
}

/**
 * Resuelve el ejecutable de T3 Code: env.SNF_T3 -> config.t3.ruta -> where.exe t3 ->
 * `~/.t3/bin/t3.cmd` -> `%LOCALAPPDATA%\Programs\T3 Code\resources\bin\t3.cmd`.
 */
export function resolverT3({
  config,
  env = process.env,
  donde = dondeWindows,
  existe = existsSync,
}: {
  config?: any;
  env?: Record<string, string | undefined>;
  donde?: (nombre: string) => string[];
  existe?: (ruta: string) => boolean;
} = {}) {
  const home = env?.USERPROFILE || env?.HOME || homedir();
  const localAppData = env?.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const fallbacks = [
    join(home, '.t3', 'bin', 't3.cmd'),
    join(localAppData, 'Programs', 'T3 Code', 'resources', 'bin', 't3.cmd'),
  ];
  const rutaConfig = typeof config?.t3?.ruta === 'string' ? config.t3.ruta.trim() : '';
  return resolverPrograma('t3', 'SNF_T3', {
    env,
    donde,
    rutaConfig,
    fallbacks,
    existe,
  });
}

/**
 * Vincula la carpeta de trabajo (o `configT3.proyecto`) como proyecto «SnetForever» en T3 Code.
 * Devuelve `{ ok: true, proyecto, salida }` o `{ ok: false, tipo: 'sin_instalar' | 'servidor_cerrado' | 'fallo', detalle }`.
 */
export async function vincularProyecto({
  programa,
  configT3,
  trabajo,
  env = process.env,
  ejecutar = ejecutarPrograma,
  tiempoMax = 15_000,
}: {
  programa?: any;
  configT3?: any;
  trabajo?: string;
  env?: Record<string, string | undefined>;
  ejecutar?: typeof ejecutarPrograma;
  tiempoMax?: number;
} = {}) {
  const c = normalizarPrograma(programa);
  if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
    return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC' };
  }
  let proyecto: string;
  try {
    proyecto = objetivoProyecto(configT3, trabajo, env).proyecto;
  } catch (e) {
    return { ok: false, tipo: 'fallo', detalle: e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever' };
  }
  const args = ['project', 'add', ...argsBaseDir(configT3), '--title', 'SnetForever', proyecto];
  const r = await ejecutar(c, args, { env: entorno(env), tiempoMax, despejar: false });
  if (r.error === 'ENOENT') return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC' };
  if (r.error) {
    const [, detalle] = ERRORES_ARRANQUE[r.error] || ['fallo', `no se pudo arrancar (${r.error})`];
    return { ok: false, tipo: 'fallo', detalle };
  }
  if (r.tiempo) return { ok: false, tipo: 'fallo', detalle: 'tiempo agotado' };
  const combinado = `${r.stderr}\n${r.stdout}`.trim();
  if (r.codigo === 0) {
    log('info', 't3 vincularProyecto: ok');
    return { ok: true, proyecto, salida: String(r.stdout || r.stderr || '').trim() };
  }
  if (ERROR_SERVIDOR.test(combinado)) {
    log('aviso', 't3 vincularProyecto: servidor_cerrado');
    return { ok: false, tipo: 'servidor_cerrado', detalle: 'el servidor de T3 Code no está abierto' };
  }
  log('aviso', 't3 vincularProyecto: fallo');
  return { ok: false, tipo: 'fallo', detalle: corto(combinado) || `código ${r.codigo}` };
}

/**
 * Comprueba instalación, versión, servidor activo y proyecto vinculado de T3 Code.
 * Si el objetivo es la carpeta de trabajo por defecto y aún no está vinculada, intenta vincularla una sola vez.
 */
export async function comprobar(programa: any, {
  configT3,
  trabajo,
  env = process.env,
  ejecutar = ejecutarPrograma,
  tiempoMax = 15_000,
}: {
  configT3?: any;
  trabajo?: string;
  env?: Record<string, string | undefined>;
  ejecutar?: typeof ejecutarPrograma;
  tiempoMax?: number;
} = {}) {
  const c = normalizarPrograma(programa);
  if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
    return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
  }
  const t0 = Date.now();
  const envLimpio = entorno(env);
  const v = await ejecutar(c, ['--version'], { env: envLimpio, tiempoMax, despejar: false });
  if (v.error === 'ENOENT') return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
  if (v.error) {
    const motivo = (ERRORES_ARRANQUE[v.error] || [])[1] || 'no se pudo comprobar la cuenta';
    return { estado: 'desconocido', motivo };
  }
  if (v.tiempo) return { estado: 'desconocido', motivo: 'tiempo agotado' };
  const salidaV = `${v.stdout}\n${v.stderr}`;
  const version = (salidaV.match(/(\d+\.\d+\.\d+[^\s]*)/) || [])[1] || String(v.stdout || '').trim().slice(0, 40) || undefined;

  let objetivo: { proyecto: string; esDefecto: boolean };
  try {
    objetivo = objetivoProyecto(configT3, trabajo, env);
  } catch (e) {
    const motivo = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
    return { estado: 'desconocido', version, motivo };
  }

  const quedan = Math.max(1000, tiempoMax - (Date.now() - t0));
  const args = ['thread', 'list', '--json', ...argsBaseDir(configT3), '--project', objetivo.proyecto];
  const r = await ejecutar(c, args, { env: envLimpio, tiempoMax: quedan, despejar: false });
  if (r.error === 'ENOENT') return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
  if (r.error) {
    const motivo = (ERRORES_ARRANQUE[r.error] || [])[1] || 'no se pudo comprobar la cuenta';
    return { estado: 'desconocido', version, motivo };
  }
  if (r.tiempo) return { estado: 'desconocido', version, motivo: 'tiempo agotado' };
  if (r.codigo === 0) {
    log('info', `t3 comprobar: ok (versión ${version || '?'})`);
    return { estado: 'ok', version, vinculado: true };
  }

  const combinado = `${r.stderr}\n${r.stdout}`.trim();
  if (ERROR_SERVIDOR.test(combinado)) {
    log('info', `t3 comprobar: servidor_cerrado (versión ${version || '?'})`);
    return { estado: 'sin_sesion', version, servidorCerrado: true, motivo: 'el servidor de T3 Code no está abierto' };
  }
  if (ERROR_SIN_PROYECTO.test(combinado)) {
    if (objetivo.esDefecto) {
      const quedanVinc = Math.max(1000, tiempoMax - (Date.now() - t0));
      const vinc = await vincularProyecto({
        programa: c,
        configT3,
        trabajo: objetivo.proyecto,
        env,
        ejecutar,
        tiempoMax: quedanVinc,
      });
      if (vinc.ok) {
        log('info', `t3 comprobar: ok tras vincular (versión ${version || '?'})`);
        return { estado: 'ok', version, vinculado: true };
      }
      if (vinc.tipo === 'servidor_cerrado') {
        return { estado: 'sin_sesion', version, servidorCerrado: true, motivo: vinc.detalle };
      }
      return { estado: 'sin_vincular', version, motivo: vinc.detalle || 'el proyecto no está vinculado en T3 Code' };
    }
    log('info', `t3 comprobar: sin_vincular (versión ${version || '?'})`);
    return { estado: 'sin_vincular', version, motivo: 'el proyecto no está vinculado en T3 Code' };
  }

  log('info', `t3 comprobar: desconocido (versión ${version || '?'})`);
  return { estado: 'desconocido', version, motivo: corto(combinado) || 'no se pudo comprobar la cuenta' };
}

function clasificarFalloT3(r: any, json: any): { tipo: string; detalle: string } {
  if (r.error) {
    const [tipo, detalle] = ERRORES_ARRANQUE[r.error] || ['fallo', `no se pudo arrancar (${r.error})`];
    return { tipo, detalle };
  }
  if (r.tiempo) return { tipo: 'tiempo', detalle: 'tiempo agotado' };
  if (r.truncado) return { tipo: 'fallo', detalle: 'respuesta demasiado grande' };
  const errTexto = typeof json?.error === 'string'
    ? json.error
    : (json?.error && typeof json.error === 'object' && typeof json.error.message === 'string' ? json.error.message : '');
  const combinado = [errTexto, r.stderr, r.stdout].filter(Boolean).join('\n');
  if (ERROR_SERVIDOR.test(combinado)) return { tipo: 'sin_sesion', detalle: 'el servidor de T3 Code no está abierto' };
  if (ERROR_SIN_PROYECTO.test(combinado)) return { tipo: 'sin_vincular', detalle: 'el proyecto no está vinculado en T3 Code' };
  if (ERROR_LIMITE.test(combinado)) return { tipo: 'limite', detalle: corto(combinado) || 'límite alcanzado' };
  if (ERROR_SESION.test(combinado)) return { tipo: 'sin_sesion', detalle: corto(combinado) || 'sin sesión' };
  if (errTexto) return { tipo: 'fallo', detalle: corto(errTexto) };
  if (r.codigo !== 0) return { tipo: 'fallo', detalle: corto(r.stderr) || `código ${r.codigo}` };
  return { tipo: 'fallo', detalle: 'respuesta ilegible' };
}

/**
 * Envía una pregunta a T3 Code mediante `thread send` (si hay hilo previo y `!nueva`) o `thread start`.
 * Si `thread send` falla porque el hilo ya no existe, limpia la memoria y reintenta una vez con `thread start`.
 */
export async function preguntar(opciones: {
  programa?: any;
  iaModelo?: any;
  sistema?: string;
  entrada?: string;
  nueva?: boolean;
  pj?: string;
  trabajo?: string;
  env?: Record<string, string | undefined>;
  configT3?: any;
  memoria?: any;
  ejecutar?: typeof ejecutarPrograma;
  despejar?: typeof despejarTrabajo;
  tiempoMax?: number;
} = {}, extra?: any) {
  const opts = opciones && typeof opciones === 'object' && 'ruta' in opciones && !('programa' in opciones)
    ? { ...(extra || {}), programa: opciones }
    : (opciones || {});
  const {
    programa,
    sistema = '',
    entrada = '',
    nueva = false,
    pj = '',
    trabajo,
    env = process.env,
    configT3,
    memoria = memoriaDefecto,
    ejecutar = ejecutarPrograma,
    despejar = despejarTrabajo,
    tiempoMax = TIEMPO_T3,
  } = opts;
  const t0 = Date.now();
  const c = normalizarPrograma(programa);
  if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
    const ms = Date.now() - t0;
    log('aviso', `t3 fallo sin_instalar en ${ms} ms`);
    return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC', ms };
  }
  try {
    despejar({ env });
  } catch (e) {
    const ms = Date.now() - t0;
    const detalle = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
    log('aviso', `t3 fallo fallo en ${ms} ms`);
    return { ok: false, tipo: 'fallo', detalle, ms };
  }

  let proyectoOTrabajo: string;
  try {
    proyectoOTrabajo = objetivoProyecto(configT3, trabajo, env).proyecto;
  } catch (e) {
    const ms = Date.now() - t0;
    const detalle = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
    log('aviso', `t3 fallo fallo en ${ms} ms`);
    return { ok: false, tipo: 'fallo', detalle, ms };
  }

  const clavePj = typeof pj === 'string' ? pj.trim() : '';
  if (nueva === true && clavePj) memBorrar(memoria, clavePj);
  const hiloPrevio = !nueva && clavePj ? memObtener(memoria, clavePj) : null;
  const promptCompleto = `${sistema}\n\n---\n\n${entrada}`;
  const envLimpio = entorno(env);
  const baseArgs = argsBaseDir(configT3);
  const prov = typeof configT3?.proveedor === 'string' ? configT3.proveedor.trim() : '';
  const mod = typeof configT3?.modelo === 'string' ? configT3.modelo.trim() : '';
  const provModArgs = prov && mod ? ['--provider', prov, '--model', mod] : [];

  const correr = async (args: string[]) => {
    const quedan = tiempoMax - (Date.now() - t0);
    if (quedan <= 0) {
      return { r: { codigo: null, stdout: '', stderr: '', tiempo: true, truncado: false, error: null }, json: null };
    }
    const r = await ejecutar(c, args, {
      entrada: promptCompleto,
      env: envLimpio,
      tiempoMax: quedan,
      despejar: false,
      ...(trabajo ? { cwd: trabajo } : {}),
    });
    const json = parsearJsonT3(r.stdout);
    return { r, json };
  };

  const argsStart = ['thread', 'start', '--wait', '--json', ...baseArgs, '--title', 'SnetForever', ...provModArgs, proyectoOTrabajo, '-'];
  const argsSend = (tid: string) => ['thread', 'send', '--wait', '--json', ...baseArgs, tid, '-'];

  const evaluar = ({ r, json }: { r: any; json: any }) => {
    if (!r.error && !r.tiempo && !r.truncado && r.codigo === 0 && json && json.status === 'completed' && typeof json.reply === 'string' && json.reply.trim() !== '') {
      return { ok: true, texto: json.reply, threadId: typeof json.threadId === 'string' ? json.threadId : null };
    }
    return { ok: false, ...clasificarFalloT3(r, json), combinado: `${r.stderr}\n${r.stdout}\n${json?.error ?? ''}` };
  };

  let intento = await correr(hiloPrevio ? argsSend(hiloPrevio) : argsStart);
  let res = evaluar(intento);
  if (!res.ok && hiloPrevio) {
    const fail = res as { ok: false; tipo: string; combinado: string };
    const hiloPerdido = ERROR_HILO_PERDIDO.test(fail.combinado)
      || !['tiempo', 'sin_instalar', 'sin_sesion', 'sin_vincular', 'limite'].includes(fail.tipo);
    if (hiloPerdido && tiempoMax - (Date.now() - t0) > 0) {
      if (clavePj) memBorrar(memoria, clavePj);
      intento = await correr(argsStart);
      res = evaluar(intento);
    }
  }

  const ms = Date.now() - t0;
  if (res.ok) {
    const okRes = res as { ok: true; texto: string; threadId: string | null };
    if (clavePj && okRes.threadId) memGuardar(memoria, clavePj, okRes.threadId);
    log('info', `t3 respondió en ${ms} ms`);
    return { ok: true, texto: okRes.texto, ms };
  }
  const failRes = res as { ok: false; tipo: string; detalle: string };
  log('aviso', `t3 fallo ${failRes.tipo} en ${ms} ms`);
  return { ok: false, tipo: failRes.tipo, detalle: failRes.detalle, ms };
}
