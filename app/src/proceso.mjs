// Mecánica común para lanzar los programas de IA del PC (AGY, T3 Code, Claude Code y Codex): buscar el programa,
// lanzarlo sin inyección por cmd.exe, matarlo por su PID (nunca por nombre), limitar la salida a 1 MB y recordar
// opciones o conversaciones. La usan agy.mjs, t3.mjs, claude.mjs y codex.mjs; aquí no hay nada propio de ningún proveedor.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { carpetaTrabajo, despejarTrabajo } from './rutas.mjs';
export const MAX_SALIDA = 1024 * 1024; // como mucho 1 MB de salida de la IA
export const TIEMPO_AYUDA = 30_000;
// Prefijos de las variables de Anthropic que harían pagar por uso o desviar la llamada (se quitan, sin mirar mayúsculas,
// en el entorno de los motores; claude.mjs conserva CLAUDE_CODE_OAUTH_TOKEN, que no casa con ninguno).
export const PREFIJOS_ANTHROPIC = ['ANTHROPIC_', 'CLAUDE_CODE_USE_', 'CLAUDE_CODE_API_KEY_'];
// Prefijos de claves de API que se quitan del entorno de los motores gestionados (AGY y T3 Code) para no pagar por API.
export const PREFIJOS_API = [
    ...PREFIJOS_ANTHROPIC,
    'CLAUDE_CODE_OAUTH_',
    'OPENAI_',
    'AZURE_OPENAI_',
    'GEMINI_API_',
    'GOOGLE_API_',
];
const VIDA_OPCIONES = 10 * 60_000; // las opciones detectadas se recuerdan 10 minutos (mientras no cambie el programa)
const MAX_MEMORIA_SESION = 100;
/** Devuelve una copia de `env` sin las variables que empiecen por alguno de `prefijos` (sin mirar mayúsculas). */
export function limpiarEntorno(env = process.env, { prefijos = PREFIJOS_API, conservar = [] } = {}) {
    const mantener = new Set(conservar.map((k) => String(k).toUpperCase()));
    const salida = {};
    for (const [k, v] of Object.entries(env || {})) {
        const mayus = k.toUpperCase();
        if (mantener.has(mayus) || !prefijos.some((p) => mayus.startsWith(p)))
            salida[k] = v;
    }
    return salida;
}
// Programas de Windows con ruta absoluta (nunca se busca cmd.exe, taskkill ni where.exe en el PATH).
export function sistema32(nombre) {
    return join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'System32', nombre);
}
export function tipoDe(ruta) {
    const e = extname(ruta).toLowerCase();
    if (e === '.cmd' || e === '.bat')
        return 'cmd';
    if (e === '.mjs' || e === '.js')
        return 'node';
    return 'exe';
}
export function dondeWindows(nombre) {
    try {
        const r = spawnSync(sistema32('where.exe'), [nombre], { encoding: 'utf8', windowsHide: true });
        if (r.status !== 0 || !r.stdout)
            return [];
        return r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    }
    catch {
        return [];
    }
}
/**
 * Encuentra un programa: la variable `variable` del entorno (p. ej. SNF_CLAUDE), opcionalmente `rutaConfig`,
 * el primer `.exe` de `where.exe <nombre>` (y si no hay, el `.cmd`), o el primer fallback existente en `fallbacks`.
 * Devuelve {ruta, tipo: 'exe' | 'cmd' | 'node'} o null. El tipo 'node' (un .mjs/.js) solo sirve para las pruebas.
 */
export function resolverPrograma(nombre, variable, { env = process.env, donde = dondeWindows, rutaConfig, fallbacks = [], existe = existsSync, } = {}) {
    const deEnv = typeof env?.[variable] === 'string' ? env[variable].trim() : '';
    if (deEnv)
        return { ruta: deEnv, tipo: tipoDe(deEnv) };
    const deConfig = typeof rutaConfig === 'string' ? rutaConfig.trim() : '';
    if (deConfig)
        return { ruta: deConfig, tipo: tipoDe(deConfig) };
    const lista = (donde(nombre) || []).filter(Boolean);
    const termina = (x) => lista.find((r) => r.toLowerCase().endsWith(x));
    const exe = termina('.exe');
    if (exe)
        return { ruta: exe, tipo: 'exe' };
    const cmd = termina('.cmd');
    if (cmd)
        return { ruta: cmd, tipo: 'cmd' };
    for (const fb of Array.isArray(fallbacks) ? fallbacks : []) {
        if (typeof fb === 'string' && fb.trim() && existe(fb))
            return { ruta: fb, tipo: tipoDe(fb) };
    }
    return null;
}
// ---------- lanzar el proceso ----------
const PELIGROSOS_CMD = /["%^&|<>!\r\n]/;
/** Un argumento puede ir en la línea de cmd.exe solo si no tiene `"`, `%`, `^`, `&`, `|`, `<`, `>`, `!`, CR ni LF. */
export function argumentoValidoCmd(a) {
    return !PELIGROSOS_CMD.test(String(a));
}
const comillas = (a) => `"${a}"`;
function lanzar(c, args, env, cwd) {
    const base = { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] };
    if (c.tipo === 'cmd') {
        // En cmd.exe no hay forma fiable de escapar: lo que no sea seguro no se lanza.
        if (![c.ruta, ...args].every(argumentoValidoCmd))
            throw Object.assign(new Error('argumento no válido para cmd.exe'), { code: 'ARG_NO_VALIDO' });
        // cmd.exe /d /s /c "<ruta> <args entre comillas>": las comillas dobles conservan también la cadena vacía.
        const linea = [comillas(c.ruta), ...args.map(comillas)].join(' ');
        return spawn(sistema32('cmd.exe'), ['/d', '/s', '/c', `"${linea}"`], { ...base, windowsVerbatimArguments: true });
    }
    if (c.tipo === 'node')
        return spawn(process.execPath, [c.ruta, ...args], base);
    return spawn(c.ruta, args, base);
}
/** Mata al hijo por su PID (en Windows, con su árbol: hay cmd.exe de por medio). Nunca por nombre. */
export function matar(hijo) {
    try {
        if (process.platform === 'win32' && hijo.pid) {
            // Con cmd.exe de por medio hay que cerrar todo el árbol de procesos.
            spawnSync(sistema32('taskkill.exe'), ['/pid', String(hijo.pid), '/t', '/f'], { windowsHide: true });
        }
        else {
            hijo.kill('SIGKILL');
        }
    }
    catch {
        // ya no existe
    }
    try {
        hijo.kill();
    }
    catch {
        // ya no existe
    }
}
/**
 * Ejecuta `<programa> <args>` en la carpeta de trabajo (antes se despeja salvo `despejar: false`) con el entorno `env`,
 * que es obligatorio (cada motor pasa el suyo, ya limpio). Resuelve siempre: {codigo, stdout, stderr, tiempo, truncado, error}.
 */
export function ejecutar(c, args, { entrada, tiempoMax = TIEMPO_AYUDA, env, maxBytes = MAX_SALIDA, cwd, despejar = true } = {}) {
    return new Promise((resolver) => {
        let hijo;
        try {
            if (!env)
                throw Object.assign(new Error('falta el entorno'), { code: 'SIN_ENTORNO' });
            const envTrabajo = env && env.SNF_DATOS ? env : process.env;
            let dir = cwd;
            if (despejar) {
                try {
                    despejarTrabajo({ env: envTrabajo }); // la IA siempre se lanza en una carpeta vacía
                }
                catch (e) {
                    throw Object.assign(new Error('carpeta de trabajo'), { code: e.code === 'DATOS' ? 'DATOS' : 'TRABAJO' });
                }
            }
            if (!dir) {
                try {
                    dir = carpetaTrabajo(envTrabajo);
                }
                catch (e) {
                    throw Object.assign(new Error('carpeta de trabajo'), { code: e.code === 'DATOS' ? 'DATOS' : 'TRABAJO' });
                }
            }
            hijo = lanzar(c, args, env, dir);
        }
        catch (e) {
            resolver({ codigo: null, stdout: '', stderr: '', tiempo: false, truncado: false, error: e.code || 'SPAWN' });
            return;
        }
        const trozos = { stdout: [], stderr: [] };
        const bytes = { stdout: 0, stderr: 0 };
        let truncado = false;
        let tiempo = false;
        let error = null;
        let terminado = false;
        const recoger = (que) => (b) => {
            if (bytes[que] >= maxBytes) {
                if (!truncado) {
                    truncado = true;
                    matar(hijo);
                }
                return;
            }
            const resto = maxBytes - bytes[que];
            const parte = b.length > resto ? b.subarray(0, resto) : b;
            trozos[que].push(parte);
            bytes[que] += parte.length;
            if (b.length > resto) {
                truncado = true;
                matar(hijo);
            }
        };
        hijo.stdout.on('data', recoger('stdout'));
        hijo.stderr.on('data', recoger('stderr'));
        const fin = (codigo) => {
            if (terminado)
                return;
            terminado = true;
            clearTimeout(reloj);
            clearTimeout(rematar);
            resolver({
                codigo,
                stdout: Buffer.concat(trozos.stdout).toString('utf8'),
                stderr: Buffer.concat(trozos.stderr).toString('utf8'),
                tiempo,
                truncado,
                error,
            });
        };
        let rematar = null;
        const reloj = setTimeout(() => {
            tiempo = true;
            matar(hijo);
            rematar = setTimeout(() => fin(null), 3000); // si el cierre no llega, se da por muerto igualmente
        }, tiempoMax);
        hijo.on('error', (e) => {
            error = e.code || 'ERROR';
            fin(null);
        });
        hijo.on('close', (codigo) => fin(codigo));
        hijo.stdin.on('error', () => { }); // el hijo puede cerrar antes de leer todo
        hijo.stdin.end(entrada === undefined ? undefined : Buffer.from(entrada, 'utf8'));
    });
}
// ---------- JSON dentro de un texto ----------
// Objeto JSON que empieza en `inicio`: hasta su `}` emparejado (sin contar llaves dentro de cadenas). {valor, fin} o null.
function objetoJsonDesde(texto, inicio) {
    let profundidad = 0;
    let enCadena = false;
    let escape = false;
    for (let i = inicio; i < texto.length; i++) {
        const ch = texto[i];
        if (enCadena) {
            if (escape)
                escape = false;
            else if (ch === '\\')
                escape = true;
            else if (ch === '"')
                enCadena = false;
        }
        else if (ch === '"')
            enCadena = true;
        else if (ch === '{')
            profundidad++;
        else if (ch === '}' && --profundidad === 0) {
            try {
                return { valor: JSON.parse(texto.slice(inicio, i + 1)), fin: i + 1 };
            }
            catch {
                return null;
            }
        }
    }
    return null;
}
/**
 * Todos los objetos JSON `{…}` del texto, aunque haya líneas de aviso antes, entre ellos o después (los de dentro de
 * otro objeto no cuentan aparte). Sirve para leer la salida de `auth status` / `login status`.
 */
export function objetosJson(texto) {
    const lista = [];
    let desde = 0;
    for (;;) {
        const inicio = texto.indexOf('{', desde);
        if (inicio < 0)
            return lista;
        const o = objetoJsonDesde(texto, inicio);
        if (!o) {
            desde = inicio + 1;
            continue;
        }
        if (o.valor && typeof o.valor === 'object' && !Array.isArray(o.valor))
            lista.push(o.valor);
        desde = o.fin;
    }
}
// ---------- memoria de opciones ----------
/**
 * Dos usos:
 * 1. Con `detectar(c, quedan)`: memoria de la información de un programa (versión, opciones…). Se recuerda por
 *    ruta mientras el programa no cambie (misma fecha de modificación) y no pasen 10 minutos.
 * 2. Sin función (`crearMemoria()` o `crearMemoria({ maxEntradas })`): memoria en RAM por clave (p. ej. `pj` ->
 *    `conversation_id` o `threadId`), acotada a `maxEntradas` entradas por recencia.
 */
export function crearMemoria(detectar) {
    if (typeof detectar !== 'function') {
        const max = Number.isInteger(detectar?.maxEntradas) && detectar.maxEntradas > 0 ? detectar.maxEntradas : MAX_MEMORIA_SESION;
        const sesiones = new Map();
        const normalizar = (clave) => (typeof clave === 'string' && clave.trim() ? clave.trim() : '');
        return {
            obtener(clave) {
                const k = normalizar(clave);
                return k ? sesiones.get(k) ?? null : null;
            },
            guardar(clave, valor) {
                const k = normalizar(clave);
                const v = typeof valor === 'string' && valor.trim() ? valor.trim() : '';
                if (!k || !v)
                    return;
                sesiones.delete(k);
                sesiones.set(k, v);
                while (sesiones.size > max)
                    sesiones.delete(sesiones.keys().next().value);
            },
            borrar(clave) {
                const k = normalizar(clave);
                if (k)
                    sesiones.delete(k);
            },
            limpiar() {
                sesiones.clear();
            },
            olvidar() {
                sesiones.clear();
            },
        };
    }
    const mapa = new Map(); // ruta -> {mtime, t, ...información}
    return {
        olvidar() {
            mapa.clear();
        },
        async obtener(c, limite = TIEMPO_AYUDA) {
            const inicio = Date.now();
            let mtime = 0;
            try {
                mtime = statSync(c.ruta).mtimeMs;
            }
            catch {
                // sin fecha: no se recuerda
            }
            const previo = mapa.get(c.ruta);
            if (previo && previo.mtime === mtime && Date.now() - previo.t < VIDA_OPCIONES)
                return previo;
            const fallo = (error) => ({ error, opciones: new Set() });
            const quedan = () => Math.min(TIEMPO_AYUDA, limite - (Date.now() - inicio));
            if (quedan() <= 0)
                return fallo('TIEMPO');
            const r = await detectar(c, quedan);
            if (r.error)
                return fallo(r.error);
            const nuevo = { ...r, mtime, t: Date.now() };
            mapa.set(c.ruta, nuevo);
            return nuevo;
        },
    };
}
/**
 * Qué se sabe de un proceso por su pid (para el cerrojo de la app): `{vive: false}` si no existe, o
 * `{vive: true, nombre?, inicio?}` (nombre sin `.exe`; inicio en ms desde 1970). Lo que no se pueda saber no se inventa: queda
 * sin poner y quien llama lo trata como «vivo», que es lo seguro. Fuera de Windows solo dice si vive.
 * `consultar(pid)` existe para las pruebas y devuelve el texto «nombre|inicio ISO».
 */
export function infoProceso(pid, { consultar = consultarWindows } = {}) {
    if (!Number.isInteger(pid) || pid <= 0)
        return { vive: false };
    try {
        process.kill(pid, 0);
    }
    catch (e) {
        if (e.code === 'ESRCH')
            return { vive: false };
        // EPERM: existe pero no es nuestro
    }
    const info = { vive: true };
    try {
        const texto = consultar(pid);
        // «nombre|inicio»: el nombre siempre se puede leer; el inicio puede faltar (un proceso protegido niega StartTime).
        const m = /^([^|]+)\|(\S*)\s*$/.exec(String(texto ?? '').trim());
        if (m) {
            info.nombre = m[1];
            const inicio = m[2] ? Date.parse(m[2]) : NaN;
            if (Number.isFinite(inicio))
                info.inicio = inicio;
        }
    }
    catch {
        // no se pudo saber
    }
    return info;
}
function consultarWindows(pid) {
    if (process.platform !== 'win32')
        return '';
    // El nombre y el inicio se piden por separado: con un proceso protegido (svchost, System) StartTime da «acceso denegado».
    const orden = `$p = Get-Process -Id ${Number(pid)} -ErrorAction Stop; $i = ''; try { $i = $p.StartTime.ToUniversalTime().ToString('o') } catch { }; [Console]::Out.Write($p.ProcessName + '|' + $i)`;
    const r = spawnSync(sistema32(join('WindowsPowerShell', 'v1.0', 'powershell.exe')), ['-NoProfile', '-NonInteractive', '-Command', orden], {
        encoding: 'utf8', windowsHide: true, timeout: 15_000,
    });
    return r.status === 0 ? r.stdout : '';
}
