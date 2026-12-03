// Motor T3 Code (`t3` / `t3.cmd`). Conecta con el servidor local de T3 Code exclusivamente a través de proceso.mjs
// (sin lanzar procesos directamente ni usar red propia). Mantiene un `threadId` por personaje en memoria, soporta vinculación
// de proyecto (`vincularProyecto`) y despeja la carpeta de trabajo antes de cada turno.
import * as fsReal from 'node:fs';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { log } from './registro.mjs';
import { carpetaTrabajo, despejarTrabajo } from './rutas.mjs';
import { resolverPrograma, dondeWindows, tipoDe, ejecutar as ejecutarPrograma, crearMemoria, objetosJson, limpiarEntorno, } from './proceso.mjs';
export const TIEMPO_T3 = 360_000;
const ERROR_SERVIDOR = /no running t3 code server|start t3 code|econnrefused|server.*not running|cannot connect.*t3/i;
const ERROR_SIN_PROYECTO = /no t3 code project matches|not a project|ProjectNotFound|ThreadProjectNotFoundError/i;
const ERROR_HILO_PERDIDO = /thread.*not found|ThreadNotFound|unknown thread|no such thread/i;
const ERROR_SESION = /not logged in|unauthorized|401|authentication|sign in|login required/i;
const ERROR_LIMITE = /quota|rate limit|usage limit|limit reached|too many requests|overloaded|429/i;
const ERRORES_ARRANQUE = {
    ENOENT: ['sin_instalar', 't3 no está en este PC'],
    TIEMPO: ['tiempo', 'tiempo agotado'],
    ARG_NO_VALIDO: ['fallo', 'la ruta de T3 Code o de los datos tiene caracteres no admitidos (& ! % ^ …)'],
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
function homeDe(env = process.env) {
    return env?.USERPROFILE || env?.HOME || homedir();
}
function expandirHome(ruta, env = process.env) {
    const r = typeof ruta === 'string' ? ruta.trim() : '';
    if (!r)
        return '';
    if (r === '~')
        return homeDe(env);
    if (r.startsWith('~/') || r.startsWith('~\\'))
        return join(homeDe(env), r.slice(2));
    return r;
}
function argsBaseDir(configT3, env = process.env) {
    const baseDir = expandirHome(configT3?.baseDir, env);
    return baseDir ? ['--base-dir', baseDir] : [];
}
function esFavoritoT3(favorites, instanceId, slug) {
    if (!favorites)
        return false;
    const compuesto = `${instanceId}/${slug}`;
    const compuestoDos = `${instanceId}:${slug}`;
    if (Array.isArray(favorites)) {
        for (const f of favorites) {
            if (typeof f === 'string') {
                const t = f.trim();
                if (t === slug || t === compuesto || t === compuestoDos)
                    return true;
            }
            else if (f && typeof f === 'object') {
                const fSlug = String(f.slug || f.model || f.modelSlug || f.id || '').trim();
                const fProv = String(f.instanceId || f.provider || f.providerId || '').trim();
                if (fSlug === compuesto || fSlug === compuestoDos)
                    return true;
                if (fSlug === slug && (!fProv || fProv === instanceId))
                    return true;
            }
        }
        return false;
    }
    if (typeof favorites === 'object') {
        const porInst = favorites[instanceId];
        if (Array.isArray(porInst))
            return porInst.includes(slug) || porInst.includes(compuesto);
        if (porInst && typeof porInst === 'object')
            return Boolean(porInst[slug]);
        if (favorites[compuesto] === true || favorites[slug] === true)
            return true;
    }
    return false;
}
function extraerLegacyPorDriver(manifest) {
    const mapa = new Map();
    if (!manifest || typeof manifest !== 'object')
        return mapa;
    const poner = (driver, slug) => {
        const s = typeof slug === 'string' ? slug.trim() : '';
        if (!driver || !s)
            return;
        if (!mapa.has(driver))
            mapa.set(driver, new Set());
        mapa.get(driver).add(s);
    };
    const revisarLista = (driver, lista, forzarLegacy = false) => {
        if (!Array.isArray(lista))
            return;
        for (const m of lista) {
            if (typeof m === 'string') {
                if (forzarLegacy)
                    poner(driver, m);
            }
            else if (m && typeof m === 'object') {
                const drv = String(m.driver || m.provider || driver || '').trim();
                if (forzarLegacy || m.status === 'legacy')
                    poner(drv, m.slug || m.id || m.model);
            }
        }
    };
    const revisarMapaDrivers = (obj) => {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj))
            return;
        const saltar = new Set(['version', 'schemaVersion', 'updatedAt', 'models', 'currentModels', 'legacyModels', 'providers', 'drivers']);
        for (const [drv, entry] of Object.entries(obj)) {
            if (saltar.has(drv) || !entry || typeof entry !== 'object')
                continue;
            if (Array.isArray(entry)) {
                revisarLista(drv, entry, false);
            }
            else {
                revisarLista(drv, entry.models, false);
                revisarLista(drv, entry.allModels, false);
                revisarLista(drv, entry.catalog, false);
                revisarLista(drv, entry.legacyModels, true);
                revisarLista(drv, entry.deprecatedModels, true);
            }
        }
    };
    revisarMapaDrivers(manifest.providers);
    revisarMapaDrivers(manifest.drivers);
    revisarMapaDrivers(manifest);
    if (Array.isArray(manifest.models))
        revisarLista('', manifest.models, false);
    else if (manifest.models && typeof manifest.models === 'object')
        revisarMapaDrivers(manifest.models);
    if (manifest.legacyModels && typeof manifest.legacyModels === 'object' && !Array.isArray(manifest.legacyModels)) {
        for (const [drv, lista] of Object.entries(manifest.legacyModels)) {
            revisarLista(drv, lista, true);
        }
    }
    return mapa;
}
function extraerCurrentModelsDeManifest(manifest, driver) {
    if (!manifest || typeof manifest !== 'object' || !driver)
        return [];
    const revisarEntrada = (entry) => {
        if (!entry)
            return null;
        if (Array.isArray(entry))
            return entry.filter((m) => m?.status !== 'legacy');
        if (Array.isArray(entry.currentModels))
            return entry.currentModels;
        if (Array.isArray(entry.models))
            return entry.models.filter((m) => m?.status !== 'legacy');
        return null;
    };
    const deProviders = revisarEntrada(manifest.providers?.[driver]);
    if (deProviders)
        return deProviders;
    const deDrivers = revisarEntrada(manifest.drivers?.[driver]);
    if (deDrivers)
        return deDrivers;
    const directo = revisarEntrada(manifest[driver]);
    if (directo)
        return directo;
    if (manifest.currentModels && typeof manifest.currentModels === 'object') {
        if (Array.isArray(manifest.currentModels[driver]))
            return manifest.currentModels[driver];
        if (Array.isArray(manifest.currentModels)) {
            return manifest.currentModels.filter((m) => (m?.driver || m?.provider) === driver);
        }
    }
    if (Array.isArray(manifest.models)) {
        return manifest.models.filter((m) => (m?.driver || m?.provider) === driver && m?.status !== 'legacy');
    }
    if (manifest.models && typeof manifest.models === 'object' && Array.isArray(manifest.models[driver])) {
        return manifest.models[driver].filter((m) => m?.status !== 'legacy');
    }
    return [];
}
function normalizarModelosSuscripcion(crudos, instanceId, driver, settings, legacyPorDriver) {
    const validos = (Array.isArray(crudos) ? crudos : [])
        .map((m) => (typeof m === 'string' ? { slug: m, name: m } : m))
        .filter((m) => m && typeof m === 'object' && typeof (m.slug || m.id) === 'string' && String(m.slug || m.id).trim() !== '')
        .map((m) => ({
        slug: String(m.slug || m.id).trim(),
        name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : String(m.slug || m.id).trim(),
        isDefault: m.isDefault === true,
        isCustom: m.isCustom === true,
    }));
    const prefs = settings?.providerModelPreferences?.[instanceId];
    const ocultos = new Set(Array.isArray(prefs?.hiddenModels) ? prefs.hiddenModels.map((x) => String(x).trim()) : []);
    const legacySet = legacyPorDriver.get(driver) || new Set();
    const noOcultos = validos.filter((m) => !ocultos.has(m.slug));
    const filtrados = noOcultos.filter((m) => !legacySet.has(m.slug) || m.isDefault || m.isCustom || esFavoritoT3(settings?.favorites, instanceId, m.slug));
    const elegidos = filtrados.length > 0 ? filtrados : noOcultos;
    const vistos = new Set();
    const salida = [];
    for (const m of elegidos) {
        if (vistos.has(m.slug))
            continue;
        vistos.add(m.slug);
        salida.push({ id: m.slug, nombre: m.name || m.slug, porDefecto: m.isDefault === true });
    }
    return salida;
}
/**
 * Descubre suscripciones habilitadas y modelos disponibles de T3 Code leyendo en modo solo lectura
 * `<baseDir>/caches/*.json`, `<baseDir>/userdata/settings.json` y `<baseDir>/userdata/model-manifest.json`.
 */
export function leerSuscripcionesT3({ configT3, env = process.env, fs = fsReal, } = {}) {
    const baseDir = expandirHome(configT3?.baseDir, env) || join(homeDe(env), '.t3');
    const leerJsonOpcional = (ruta) => {
        try {
            const raw = fs.readFileSync(ruta, 'utf8');
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        }
        catch {
            return null;
        }
    };
    const settings = leerJsonOpcional(join(baseDir, 'userdata', 'settings.json'));
    const manifest = leerJsonOpcional(join(baseDir, 'userdata', 'model-manifest.json'));
    const legacyPorDriver = extraerLegacyPorDriver(manifest);
    const suscripciones = [];
    const vistas = new Set();
    const dirCaches = join(baseDir, 'caches');
    let nombresCache = [];
    try {
        const entradas = fs.readdirSync(dirCaches);
        nombresCache = entradas
            .map((e) => (typeof e === 'string' ? e : e?.name || ''))
            .filter((n) => n.toLowerCase().endsWith('.json'))
            .sort();
    }
    catch {
        nombresCache = [];
    }
    for (const nombreArchivo of nombresCache) {
        const rutaArchivo = join(dirCaches, nombreArchivo);
        try {
            const st = fs.statSync(rutaArchivo);
            if (!st.isFile())
                continue;
        }
        catch {
            continue;
        }
        const j = leerJsonOpcional(rutaArchivo);
        if (!j)
            continue;
        if (typeof j.instanceId !== 'string' || !j.instanceId.trim()
            || typeof j.driver !== 'string' || !j.driver.trim()
            || j.enabled !== true
            || j.status !== 'ready'
            || settings?.providerInstances?.[j.instanceId]?.enabled === false) {
            continue;
        }
        const id = j.instanceId.trim();
        if (vistas.has(id))
            continue;
        vistas.add(id);
        const driver = j.driver.trim();
        const nombre = (typeof j.displayName === 'string' && j.displayName.trim()) ? j.displayName.trim() : id;
        const auth = (typeof j.auth?.label === 'string' && j.auth.label.trim())
            ? j.auth.label.trim()
            : (typeof j.auth?.status === 'string' ? j.auth.status.trim() : '');
        const modelos = normalizarModelosSuscripcion(j.models, id, driver, settings, legacyPorDriver);
        suscripciones.push({ id, nombre, driver, auth, modelos });
    }
    // Fallback si `<baseDir>/caches` no aportó snapshots utilizables: derivar desde settings.json + model-manifest.json
    if (suscripciones.length === 0 && settings?.providerInstances && typeof settings.providerInstances === 'object') {
        for (const [idCrudo, inst] of Object.entries(settings.providerInstances)) {
            const id = String(idCrudo || '').trim();
            if (!id || vistas.has(id) || !inst || typeof inst !== 'object' || inst.enabled === false)
                continue;
            const driver = (typeof inst.driver === 'string' && inst.driver.trim()) ? inst.driver.trim() : id;
            const nombre = (typeof inst.displayName === 'string' && inst.displayName.trim()) ? inst.displayName.trim() : id;
            const crudos = extraerCurrentModelsDeManifest(manifest, driver);
            const modelos = normalizarModelosSuscripcion(crudos, id, driver, settings, legacyPorDriver);
            vistas.add(id);
            suscripciones.push({ id, nombre, driver, auth: '', modelos });
        }
    }
    const catalogoModelos = [];
    for (const sub of suscripciones) {
        for (const m of sub.modelos) {
            catalogoModelos.push({
                id: `${sub.id}/${m.id}`,
                nombre: `${sub.nombre} · ${m.nombre}`,
                proveedor: sub.id,
                etiquetaProveedor: sub.nombre,
                modelo: m.id,
                ...(m.porDefecto ? { porDefecto: true } : {}),
            });
        }
    }
    return { baseDir, suscripciones, catalogoModelos };
}
function objetivoProyecto(configT3, trabajo, env) {
    const configurado = typeof configT3?.proyecto === 'string' ? configT3.proyecto.trim() : '';
    if (configurado)
        return { proyecto: configurado, esDefecto: false };
    const t = typeof trabajo === 'string' && trabajo.trim() ? trabajo.trim() : carpetaTrabajo(env);
    return { proyecto: t, esDefecto: true };
}
function parsearJsonT3(stdout) {
    const texto = String(stdout ?? '').trim();
    if (!texto)
        return null;
    try {
        const o = JSON.parse(texto);
        if (o && typeof o === 'object' && !Array.isArray(o))
            return o;
    }
    catch {
        // buscar objeto JSON dentro de salida mixta
    }
    const lista = objetosJson(texto);
    return lista.length > 0 ? lista[lista.length - 1] : null;
}
/**
 * Resuelve el ejecutable de T3 Code: env.SNF_T3 -> config.t3.ruta -> where.exe t3 ->
 * `~/.t3/bin/t3.cmd` -> `%LOCALAPPDATA%\Programs\T3 Code\resources\bin\t3.cmd`.
 */
export function resolverT3({ config, env = process.env, donde = dondeWindows, existe = existsSync, } = {}) {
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
export async function vincularProyecto({ programa, configT3, trabajo, env = process.env, ejecutar = ejecutarPrograma, tiempoMax = 15_000, } = {}) {
    const c = normalizarPrograma(programa);
    if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
        return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC' };
    }
    let proyecto;
    try {
        proyecto = objetivoProyecto(configT3, trabajo, env).proyecto;
    }
    catch (e) {
        return { ok: false, tipo: 'fallo', detalle: e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever' };
    }
    const args = ['project', 'add', ...argsBaseDir(configT3, env), '--title', 'SnetForever', proyecto];
    const r = await ejecutar(c, args, { env: entorno(env), tiempoMax, despejar: false });
    if (r.error === 'ENOENT')
        return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC' };
    if (r.error) {
        const [, detalle] = ERRORES_ARRANQUE[r.error] || ['fallo', `no se pudo arrancar (${r.error})`];
        return { ok: false, tipo: 'fallo', detalle };
    }
    if (r.tiempo)
        return { ok: false, tipo: 'fallo', detalle: 'tiempo agotado' };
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
export async function comprobar(programa, { configT3, trabajo, env = process.env, ejecutar = ejecutarPrograma, fs = fsReal, tiempoMax = 15_000, } = {}) {
    const c = normalizarPrograma(programa);
    if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
        return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
    }
    const t0 = Date.now();
    const envLimpio = entorno(env);
    const v = await ejecutar(c, ['--version'], { env: envLimpio, tiempoMax, despejar: false });
    if (v.error === 'ENOENT')
        return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
    if (v.error) {
        const motivo = (ERRORES_ARRANQUE[v.error] || [])[1] || 'no se pudo comprobar la cuenta';
        return { estado: 'desconocido', motivo };
    }
    if (v.tiempo)
        return { estado: 'desconocido', motivo: 'tiempo agotado' };
    const salidaV = `${v.stdout}\n${v.stderr}`;
    const version = (salidaV.match(/(\d+\.\d+\.\d+[^\s]*)/) || [])[1] || String(v.stdout || '').trim().slice(0, 40) || undefined;
    let objetivo;
    try {
        objetivo = objetivoProyecto(configT3, trabajo, env);
    }
    catch (e) {
        const motivo = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
        return { estado: 'desconocido', version, motivo };
    }
    const resultadoOk = () => {
        const { suscripciones, catalogoModelos } = leerSuscripcionesT3({ configT3, env, fs });
        const modelos = catalogoModelos.map((m) => m.id);
        return { estado: 'ok', version, vinculado: true, suscripciones, catalogoModelos, modelos };
    };
    const quedan = Math.max(1000, tiempoMax - (Date.now() - t0));
    const args = ['thread', 'list', '--json', ...argsBaseDir(configT3, env), '--project', objetivo.proyecto];
    const r = await ejecutar(c, args, { env: envLimpio, tiempoMax: quedan, despejar: false });
    if (r.error === 'ENOENT')
        return { estado: 'sin_instalar', motivo: 't3 no está en este PC' };
    if (r.error) {
        const motivo = (ERRORES_ARRANQUE[r.error] || [])[1] || 'no se pudo comprobar la cuenta';
        return { estado: 'desconocido', version, motivo };
    }
    if (r.tiempo)
        return { estado: 'desconocido', version, motivo: 'tiempo agotado' };
    if (r.codigo === 0) {
        log('info', `t3 comprobar: ok (versión ${version || '?'})`);
        return resultadoOk();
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
                return resultadoOk();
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
function clasificarFalloT3(r, json) {
    if (r.error) {
        const [tipo, detalle] = ERRORES_ARRANQUE[r.error] || ['fallo', `no se pudo arrancar (${r.error})`];
        return { tipo, detalle };
    }
    if (r.tiempo)
        return { tipo: 'tiempo', detalle: 'tiempo agotado' };
    if (r.truncado)
        return { tipo: 'fallo', detalle: 'respuesta demasiado grande' };
    const errTexto = typeof json?.error === 'string'
        ? json.error
        : (json?.error && typeof json.error === 'object' && typeof json.error.message === 'string' ? json.error.message : '');
    const combinado = [errTexto, r.stderr, r.stdout].filter(Boolean).join('\n');
    if (ERROR_SERVIDOR.test(combinado))
        return { tipo: 'sin_sesion', detalle: 'el servidor de T3 Code no está abierto' };
    if (ERROR_SIN_PROYECTO.test(combinado))
        return { tipo: 'sin_vincular', detalle: 'el proyecto no está vinculado en T3 Code' };
    if (ERROR_LIMITE.test(combinado))
        return { tipo: 'limite', detalle: corto(combinado) || 'límite alcanzado' };
    if (ERROR_SESION.test(combinado))
        return { tipo: 'sin_sesion', detalle: corto(combinado) || 'sin sesión' };
    if (errTexto)
        return { tipo: 'fallo', detalle: corto(errTexto) };
    if (r.codigo !== 0)
        return { tipo: 'fallo', detalle: corto(r.stderr) || `código ${r.codigo}` };
    return { tipo: 'fallo', detalle: 'respuesta ilegible' };
}
function resolverProveedorModelo({ iaModelo, configT3, env, fs }) {
    if (typeof iaModelo === 'string' && iaModelo.includes('/')) {
        const idx = iaModelo.indexOf('/');
        const prov = iaModelo.slice(0, idx).trim();
        const mod = iaModelo.slice(idx + 1).trim();
        if (prov && mod)
            return { proveedor: prov, modelo: mod };
    }
    const prov = typeof configT3?.proveedor === 'string' ? configT3.proveedor.trim() : '';
    const mod = typeof configT3?.modelo === 'string' ? configT3.modelo.trim() : '';
    if (prov && mod)
        return { proveedor: prov, modelo: mod };
    if (prov && !mod) {
        const { suscripciones } = leerSuscripcionesT3({ configT3, env, fs });
        const sub = suscripciones.find((s) => s.id === prov);
        if (sub && sub.modelos.length > 0) {
            const elegido = sub.modelos.find((m) => m.porDefecto) || sub.modelos[0];
            return { proveedor: prov, modelo: elegido.id };
        }
    }
    return { proveedor: '', modelo: '' };
}
/**
 * Envía una pregunta a T3 Code mediante `thread send` (si hay hilo previo y `!nueva`) o `thread start`.
 * Si `thread send` falla porque el hilo ya no existe, limpia la memoria y reintenta una vez con `thread start`.
 */
export async function preguntar(opciones = {}, extra) {
    const opts = opciones && typeof opciones === 'object' && 'ruta' in opciones && !('programa' in opciones)
        ? { ...(extra || {}), programa: opciones }
        : (opciones || {});
    const { programa, iaModelo, sistema = '', entrada = '', nueva = false, pj = '', trabajo, env = process.env, configT3, memoria = memoriaDefecto, ejecutar = ejecutarPrograma, despejar = despejarTrabajo, fs = fsReal, tiempoMax = TIEMPO_T3, } = opts;
    const t0 = Date.now();
    const c = normalizarPrograma(programa);
    if (!c || (ejecutar === ejecutarPrograma && !existsSync(c.ruta))) {
        const ms = Date.now() - t0;
        log('aviso', `t3 fallo sin_instalar en ${ms} ms`);
        return { ok: false, tipo: 'sin_instalar', detalle: 't3 no está en este PC', ms };
    }
    try {
        despejar({ env });
    }
    catch (e) {
        const ms = Date.now() - t0;
        const detalle = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
        log('aviso', `t3 fallo fallo en ${ms} ms`);
        return { ok: false, tipo: 'fallo', detalle, ms };
    }
    let proyectoOTrabajo;
    try {
        proyectoOTrabajo = objetivoProyecto(configT3, trabajo, env).proyecto;
    }
    catch (e) {
        const ms = Date.now() - t0;
        const detalle = e?.code === 'DATOS' ? 'carpeta de datos no válida' : 'la carpeta de trabajo no es de SnetForever';
        log('aviso', `t3 fallo fallo en ${ms} ms`);
        return { ok: false, tipo: 'fallo', detalle, ms };
    }
    const clavePj = typeof pj === 'string' ? pj.trim() : '';
    const { proveedor, modelo } = resolverProveedorModelo({ iaModelo, configT3, env, fs });
    const claveMem = clavePj ? `${clavePj}|${proveedor || ''}/${modelo || ''}` : '';
    if (nueva === true && claveMem)
        memBorrar(memoria, claveMem);
    const hiloPrevio = !nueva && claveMem ? memObtener(memoria, claveMem) : null;
    const promptCompleto = `${sistema}\n\n---\n\n${entrada}`;
    const envLimpio = entorno(env);
    const baseArgs = argsBaseDir(configT3, env);
    const provModArgs = proveedor && modelo ? ['--provider', proveedor, '--model', modelo] : [];
    const correr = async (args) => {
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
    const argsSend = (tid) => ['thread', 'send', '--wait', '--json', ...baseArgs, tid, '-'];
    const evaluar = ({ r, json }) => {
        if (!r.error && !r.tiempo && !r.truncado && r.codigo === 0 && json && json.status === 'completed' && typeof json.reply === 'string' && json.reply.trim() !== '') {
            return { ok: true, texto: json.reply, threadId: typeof json.threadId === 'string' ? json.threadId : null };
        }
        return { ok: false, ...clasificarFalloT3(r, json), combinado: `${r.stderr}\n${r.stdout}\n${json?.error ?? ''}` };
    };
    let intento = await correr(hiloPrevio ? argsSend(hiloPrevio) : argsStart);
    let res = evaluar(intento);
    if (!res.ok && hiloPrevio) {
        const fail = res;
        const hiloPerdido = ERROR_HILO_PERDIDO.test(fail.combinado)
            || !['tiempo', 'sin_instalar', 'sin_sesion', 'sin_vincular', 'limite'].includes(fail.tipo);
        if (hiloPerdido && tiempoMax - (Date.now() - t0) > 0) {
            if (claveMem)
                memBorrar(memoria, claveMem);
            intento = await correr(argsStart);
            res = evaluar(intento);
        }
    }
    const ms = Date.now() - t0;
    if (res.ok) {
        const okRes = res;
        if (claveMem && okRes.threadId)
            memGuardar(memoria, claveMem, okRes.threadId);
        log('info', `t3 respondió en ${ms} ms`);
        return { ok: true, texto: okRes.texto, ms };
    }
    const failRes = res;
    log('aviso', `t3 fallo ${failRes.tipo} en ${ms} ms`);
    return { ok: false, tipo: failRes.tipo, detalle: failRes.detalle, ms };
}
