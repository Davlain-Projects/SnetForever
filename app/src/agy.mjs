// Motor AGY (Google Antigravity CLI, `agy.exe`). Lanza el CLI exclusivamente a través de proceso.mjs
// (sin lanzar procesos directamente ni usar red propia). Mantiene un `conversation_id` por personaje en memoria
// para conversaciones continuadas y despeja la carpeta de trabajo antes de cada turno.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { log } from './registro.mjs';
import { despejarTrabajo } from './rutas.mjs';
import { resolverPrograma, dondeWindows, tipoDe, ejecutar as ejecutarPrograma, crearMemoria, limpiarEntorno, } from './proceso.mjs';
export const TIEMPO_AGY = 360_000;
const ESFUERZO_AGY = {
    haiku: 'low',
    sonnet: 'medium',
    opus: 'high',
};
const ALIAS_GENERICOS = new Set(['auto', 'defecto']);
const NOMBRE_MODELO = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const ERROR_SESION = /not authenticated|unauthenticated|not logged in|sign in|login required|please log in|auth(?:entication)? required|no active session|unauthorized|401/i;
const ERROR_LIMITE = /quota|rate limit|limit reached|too many requests|resource_exhausted|overloaded|429/i;
const ERRORES_ARRANQUE = {
    ENOENT: ['sin_instalar', 'agy no está en este PC'],
    TIEMPO: ['tiempo', 'tiempo agotado'],
    ARG_NO_VALIDO: ['fallo', 'la ruta de AGY o de los datos tiene caracteres no admitidos (& ! % ^ …)'],
    TRABAJO: ['fallo', 'la carpeta de trabajo no es de SnetForever'],
    DATOS: ['fallo', 'carpeta de datos no válida'],
};
const memoriaDefecto = crearMemoria();
const corto = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
function normalizarPrograma(programa) {
    if (!programa)
        return null;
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
function memObtener(mem, clave) {
    if (!mem || !clave)
        return null;
    if (mem instanceof Map)
        return mem.get(clave) ?? null;
    return typeof mem.obtener === 'function' ? mem.obtener(clave) : null;
}
function memGuardar(mem, clave, valor) {
    if (!mem || !clave || !valor)
        return;
    if (mem instanceof Map)
        mem.set(clave, valor);
    else if (typeof mem.guardar === 'function')
        mem.guardar(clave, valor);
}
function memBorrar(mem, clave) {
    if (!mem || !clave)
        return;
    if (mem instanceof Map)
        mem.delete(clave);
    else if (typeof mem.borrar === 'function')
        mem.borrar(clave);
}
export function entorno(env = process.env) {
    return limpiarEntorno(env);
}
/**
 * Resuelve el ejecutable de AGY: env.SNF_AGY -> config.agy.ruta -> where.exe agy ->
 * `%LOCALAPPDATA%\agy\bin\agy.exe` (si existe).
 */
export function resolverAgy({ config, env = process.env, donde = dondeWindows, existe = existsSync, } = {}) {
    const localAppData = env?.LOCALAPPDATA || join(env?.USERPROFILE || env?.HOME || homedir(), 'AppData', 'Local');
    const fallback = join(localAppData, 'agy', 'bin', 'agy.exe');
    const rutaConfig = typeof config?.agy?.ruta === 'string' ? config.agy.ruta.trim() : '';
    return resolverPrograma('agy', 'SNF_AGY', {
        env,
        donde,
        rutaConfig,
        fallbacks: [fallback],
        existe,
    });
}
/** Extrae el catálogo completo `{ id, nombre }` de la salida de `agy models` (JSON o texto tabulado). */
export function extraerCatalogoModelos(stdout) {
    const texto = String(stdout ?? '').trim();
    if (!texto)
        return [];
    const catalogo = [];
    const vistos = new Set();
    const agregar = (idCrudo, nombreCrudo) => {
        const id = String(idCrudo ?? '').trim();
        if (!id || !NOMBRE_MODELO.test(id) || vistos.has(id))
            return;
        const nombreLimpio = typeof nombreCrudo === 'string' ? nombreCrudo.trim() : '';
        vistos.add(id);
        catalogo.push({ id, nombre: nombreLimpio || id });
    };
    try {
        const parsed = JSON.parse(texto);
        const lista = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.models) ? parsed.models : null;
        if (lista) {
            for (const item of lista) {
                if (typeof item === 'string') {
                    agregar(item, item);
                }
                else if (item && typeof item === 'object') {
                    const id = item.id || item.slug || item.model || item.name || '';
                    const nombre = item.displayName || item.display_name || item.label || item.title || item.name || id;
                    agregar(id, nombre);
                }
            }
            return catalogo;
        }
    }
    catch {
        // salida de texto plano
    }
    const ignorar = new Set([
        'id', 'slug', 'model', 'models', 'name', 'alias', 'provider', 'status', 'available', 'default',
        'fetching', 'loading', 'error', 'warning', 'found', 'showing', 'listing', 'total',
    ]);
    for (const cruda of texto.split(/\r?\n/)) {
        const linea = cruda.replace(/^[\s*\-•]+/, '').trim();
        if (!linea || /^[-=─_]+$/.test(linea))
            continue;
        if (/^(?:fetching|loading|available\s+models)\b/i.test(linea))
            continue;
        let token = '';
        let nombre = '';
        if (linea.includes('\t')) {
            const cols = linea.split(/\t+/).map((s) => s.trim()).filter(Boolean);
            token = (cols[0] || '').replace(/[,:;]+$/, '');
            nombre = cols.slice(1).join(' ').trim() || token;
        }
        else if (/\s{2,}/.test(linea)) {
            const cols = linea.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
            token = (cols[0] || '').replace(/[,:;]+$/, '');
            nombre = cols.slice(1).join(' ').trim() || token;
        }
        else {
            const cols = linea.split(/\s+/);
            token = (cols[0] || '').replace(/[,:;]+$/, '');
            nombre = token;
        }
        if (token && !ignorar.has(token.toLowerCase())) {
            agregar(token, nombre);
        }
    }
    return catalogo;
}
/** Extrae posibles IDs de modelo de la salida de `agy models` (JSON o texto tabulado). */
export function extraerModelos(stdout) {
    return extraerCatalogoModelos(stdout).map((m) => m.id);
}
function esfuerzoDesdeSufijo(slug) {
    if (typeof slug !== 'string')
        return null;
    const m = /-(xhigh|high|medium|low)$/i.exec(slug.trim());
    return m ? m[1].toLowerCase() : null;
}
/**
 * Extrae el esfuerzo AGY (`low` / `medium` / `high` / `xhigh`) a partir de `iaModelo`
 * (nivel clásico `haiku`/`sonnet`/`opus`, `auto`/`defecto`, o slug con sufijo `-low`/`-medium`/`-high`/`-xhigh`).
 */
export function esfuerzoDe(iaModelo, modeloResuelto) {
    const crudo = typeof iaModelo === 'string' ? iaModelo.trim() : '';
    if (Object.hasOwn(ESFUERZO_AGY, crudo))
        return ESFUERZO_AGY[crudo];
    if (ALIAS_GENERICOS.has(crudo)) {
        return esfuerzoDesdeSufijo(modeloResuelto) || 'medium';
    }
    if (crudo && NOMBRE_MODELO.test(crudo)) {
        return esfuerzoDesdeSufijo(crudo) || 'medium';
    }
    return 'low';
}
/**
 * Resuelve el modelo AGY:
 * - Si `iaModelo` es un slug concreto (no `auto`/`defecto`/`haiku`/`sonnet`/`opus`), se usa directamente.
 * - En otro caso, busca en `config.agy.modelos[iaModelo]` y luego `config.agy.modelo`.
 */
export function modeloAgyDe(configAgy, iaModelo) {
    const crudo = typeof iaModelo === 'string' ? iaModelo.trim() : '';
    if (crudo && !ALIAS_GENERICOS.has(crudo) && !Object.hasOwn(ESFUERZO_AGY, crudo) && NOMBRE_MODELO.test(crudo)) {
        return crudo;
    }
    const nivel = Object.hasOwn(ESFUERZO_AGY, crudo) || ALIAS_GENERICOS.has(crudo) ? crudo : 'haiku';
    const porNivel = typeof configAgy?.modelos?.[nivel] === 'string' ? configAgy.modelos[nivel].trim() : '';
    const general = typeof configAgy?.modelo === 'string' ? configAgy.modelo.trim() : '';
    const elegido = porNivel || general;
    if (!elegido)
        return null;
    return NOMBRE_MODELO.test(elegido) ? elegido : null;
}
/**
 * Parsea la salida NDJSON (`--output-format stream-json`) de AGY.
 * Prioriza `event === 'result'` y cae a concatenar `step_update.text_delta` con `step_type === 'agent_response'`.
 */
export function parsearStreamAgy(stdout) {
    let resultado = null;
    let conversationId = null;
    const deltas = [];
    for (const cruda of String(stdout ?? '').split(/\r?\n/)) {
        const linea = cruda.trim();
        if (!linea || !linea.startsWith('{'))
            continue;
        let o;
        try {
            o = JSON.parse(linea);
        }
        catch {
            continue;
        }
        if (!o || typeof o !== 'object' || Array.isArray(o))
            continue;
        const cid = o.conversation_id ?? o.result?.conversation_id;
        if (typeof cid === 'string' && cid.trim())
            conversationId = cid.trim();
        if (o.event === 'result') {
            const cuerpo = o.result && typeof o.result === 'object' ? o.result : o;
            resultado = {
                status: typeof cuerpo.status === 'string' ? cuerpo.status : '',
                response: typeof cuerpo.response === 'string' ? cuerpo.response : '',
                conversationId: typeof cuerpo.conversation_id === 'string' && cuerpo.conversation_id.trim()
                    ? cuerpo.conversation_id.trim()
                    : conversationId,
                error: typeof cuerpo.error === 'string' ? cuerpo.error : (typeof cuerpo.message === 'string' ? cuerpo.message : ''),
            };
        }
        else if (o.event === 'step_update' || o.step_update) {
            const paso = o.step_update && typeof o.step_update === 'object' ? o.step_update : o;
            if (paso.step_type === 'agent_response' && typeof paso.text_delta === 'string') {
                deltas.push(paso.text_delta);
            }
        }
    }
    const textoDelta = deltas.join('');
    return { resultado, textoDelta, conversationId: resultado?.conversationId ?? conversationId };
}
/** Comprueba instalación, versión y sesión de AGY mediante `--version` y `models`. */
export async function comprobar(programa, { ejecutar = ejecutarPrograma, env = process.env, tiempoMax = 15_000, } = {}) {
    const c = normalizarPrograma(programa);
    if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
        return { estado: 'sin_instalar', motivo: 'agy no está en este PC' };
    }
    const t0 = Date.now();
    const envLimpio = entorno(env);
    const v = await ejecutar(c, ['--version'], { env: envLimpio, tiempoMax, despejar: false });
    if (v.error === 'ENOENT')
        return { estado: 'sin_instalar', motivo: 'agy no está en este PC' };
    if (v.error) {
        const motivo = (ERRORES_ARRANQUE[v.error] || [])[1] || 'no se pudo comprobar la cuenta';
        return { estado: 'desconocido', motivo };
    }
    if (v.tiempo)
        return { estado: 'desconocido', motivo: 'tiempo agotado' };
    const salidaV = `${v.stdout}\n${v.stderr}`;
    const version = (salidaV.match(/(\d+\.\d+\.\d+[^\s]*)/) || [])[1] || String(v.stdout || '').trim().slice(0, 40) || undefined;
    const quedan = Math.max(1000, tiempoMax - (Date.now() - t0));
    const m = await ejecutar(c, ['models'], { env: envLimpio, tiempoMax: quedan, despejar: false });
    if (m.error === 'ENOENT')
        return { estado: 'sin_instalar', motivo: 'agy no está en este PC' };
    if (m.error) {
        const motivo = (ERRORES_ARRANQUE[m.error] || [])[1] || 'no se pudo comprobar la cuenta';
        return { estado: 'desconocido', version, motivo };
    }
    if (m.tiempo)
        return { estado: 'desconocido', version, motivo: 'tiempo agotado' };
    const combinado = `${m.stdout}\n${m.stderr}`.trim();
    if (ERROR_SESION.test(combinado)) {
        log('info', `agy comprobar: sin_sesion (versión ${version || '?'})`);
        return { estado: 'sin_sesion', version, motivo: corto(combinado) || 'no se pudo comprobar la cuenta' };
    }
    const catalogoModelos = extraerCatalogoModelos(m.stdout);
    const modelos = catalogoModelos.map((x) => x.id);
    if (m.codigo === 0 && (modelos.length > 0 || String(m.stdout || '').trim().length > 0)) {
        log('info', `agy comprobar: ok (versión ${version || '?'})`);
        return { estado: 'ok', version, modelos, catalogoModelos };
    }
    log('info', `agy comprobar: desconocido (versión ${version || '?'})`);
    return { estado: 'desconocido', version, motivo: corto(combinado) || 'no se pudo comprobar la cuenta' };
}
function clasificarFallo(r, parsed) {
    if (r.error) {
        const [tipo, detalle] = ERRORES_ARRANQUE[r.error] || ['fallo', `no se pudo arrancar (${r.error})`];
        return { tipo, detalle };
    }
    if (r.tiempo)
        return { tipo: 'tiempo', detalle: 'tiempo agotado' };
    if (r.truncado)
        return { tipo: 'fallo', detalle: 'respuesta demasiado grande' };
    const mensaje = [parsed?.resultado?.error, r.stderr, r.stdout].filter(Boolean).join('\n');
    if (ERROR_SESION.test(mensaje))
        return { tipo: 'sin_sesion', detalle: corto(mensaje) || 'sin sesión' };
    if (ERROR_LIMITE.test(mensaje))
        return { tipo: 'limite', detalle: corto(mensaje) || 'límite alcanzado' };
    if (parsed?.resultado?.error)
        return { tipo: 'fallo', detalle: corto(parsed.resultado.error) };
    if (r.codigo !== 0)
        return { tipo: 'fallo', detalle: corto(r.stderr) || `código ${r.codigo}` };
    return { tipo: 'fallo', detalle: 'respuesta ilegible' };
}
/**
 * Envía una pregunta a AGY en modo stream-json + sandbox.
 * Mantiene `conversation_id` por `pj`; si reanudar falla, limpia la memoria y reintenta una vez en limpio.
 */
export async function preguntar(opciones = {}, extra) {
    const opts = opciones && typeof opciones === 'object' && 'ruta' in opciones && !('programa' in opciones)
        ? { ...(extra || {}), programa: opciones }
        : (opciones || {});
    const { programa, iaModelo = 'haiku', sistema = '', entrada = '', nueva = false, pj = '', trabajo, env = process.env, configAgy, memoria = memoriaDefecto, ejecutar = ejecutarPrograma, despejar = despejarTrabajo, tiempoMax = TIEMPO_AGY, } = opts;
    const t0 = Date.now();
    const c = normalizarPrograma(programa);
    if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
        const ms = Date.now() - t0;
        log('aviso', `agy fallo sin_instalar en ${ms} ms`);
        return { ok: false, tipo: 'sin_instalar', detalle: 'agy no está en este PC', ms };
    }
    try {
        despejar({ env });
    }
    catch (e) {
        const ms = Date.now() - t0;
        const detalle = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
        log('aviso', `agy fallo fallo en ${ms} ms`);
        return { ok: false, tipo: 'fallo', detalle, ms };
    }
    const clavePj = typeof pj === 'string' ? pj.trim() : '';
    const modelo = modeloAgyDe(configAgy, iaModelo);
    const effort = esfuerzoDe(iaModelo, modelo);
    const claveMem = clavePj ? `${clavePj}|${modelo || 'default'}` : '';
    if (nueva === true && claveMem)
        memBorrar(memoria, claveMem);
    const convPrevio = !nueva && claveMem ? memObtener(memoria, claveMem) : null;
    const promptCompleto = `${sistema}\n\n---\n\n${entrada}`;
    const stdinJson = `${JSON.stringify({ event: 'user', message: { role: 'user', content: promptCompleto } })}\n`;
    const envLimpio = entorno(env);
    const correr = async (convId) => {
        const quedan = tiempoMax - (Date.now() - t0);
        if (quedan <= 0) {
            return { r: { codigo: null, stdout: '', stderr: '', tiempo: true, truncado: false, error: null }, parsed: null };
        }
        const args = [
            '--input-format', 'stream-json',
            '--output-format', 'stream-json',
            '--sandbox',
            '--disable-slash-commands',
            '--effort', effort,
            ...(modelo ? ['--model', modelo] : []),
            ...(convId ? ['--conversation', convId] : []),
        ];
        const r = await ejecutar(c, args, {
            entrada: stdinJson,
            env: envLimpio,
            tiempoMax: quedan,
            despejar: false,
            ...(trabajo ? { cwd: trabajo } : {}),
        });
        const parsed = parsearStreamAgy(r.stdout);
        return { r, parsed };
    };
    let intento = await correr(convPrevio);
    const evaluar = ({ r, parsed }) => {
        if (!r.error && !r.tiempo && !r.truncado && r.codigo === 0) {
            const okStatus = parsed?.resultado ? parsed.resultado.status === 'SUCCESS' : true;
            const texto = (parsed?.resultado?.response || parsed?.textoDelta || '').trim();
            if (okStatus && texto) {
                return { ok: true, texto, conversationId: parsed?.conversationId ?? null };
            }
        }
        return { ok: false, ...clasificarFallo(r, parsed) };
    };
    let res = evaluar(intento);
    if (!res.ok && convPrevio && !['tiempo', 'sin_instalar', 'sin_sesion', 'limite'].includes(res.tipo)) {
        if (claveMem)
            memBorrar(memoria, claveMem);
        if (tiempoMax - (Date.now() - t0) > 0) {
            intento = await correr(null);
            res = evaluar(intento);
        }
    }
    const ms = Date.now() - t0;
    if (res.ok) {
        const okRes = res;
        if (claveMem && okRes.conversationId)
            memGuardar(memoria, claveMem, okRes.conversationId);
        log('info', `agy ${effort} respondió en ${ms} ms`);
        return { ok: true, texto: okRes.texto, ms };
    }
    const failRes = res;
    log('aviso', `agy fallo ${failRes.tipo} en ${ms} ms`);
    return { ok: false, tipo: failRes.tipo, detalle: failRes.detalle, ms };
}
