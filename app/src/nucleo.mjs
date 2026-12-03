// Núcleo de la app: une todos los módulos. Recibe las tramas que lee la captura, reúne el mensaje, prepara el
// turno, se lo pregunta a la IA (AGY, T3 Code, Claude Code o Codex, a través de motor.mjs), procesa la respuesta y
// la devuelve al juego por el buzón de las ranuras y los timbres.
//
// Por cada mensaje completo:
//   1. toca `recibido_par` o `recibido_impar` (la paridad del n del id), apunta `recibidos[pj]` y guarda su `r`;
//   2. lo pone en la cola (de una en una; como mucho 3 a la vez, contando la que se está contestando: la cuarta recibe
//      `ocupado` enseguida); en su turno comprueba las cuentas, elige el motor, prepara los datos y pregunta;
//   3. escribe el registro con `seq = max(seq guardado, c) + 1` (datos/estado.json, reescrito de forma atómica);
//   4. escribe el buzón en las ranuras de `r` a `r + 15` (la `r` del último mensaje; las 20 si aún no hay ninguna) y toca
//      el timbre de buzón;
//   5. apunta la pregunta y la respuesta en el historial.
// UNA RANURA POR MENSAJE: el «recibido» viaja solo por su timbre y por `recibidos[pj]` dentro del mismo buzón de la
// respuesta; nunca se publica un buzón aparte para él.
//
// SEGURIDAD: antes de cada turno se comprueban los motores (con memoria de 60 s, y siempre después de un error de
// cuenta), y nunca se pregunta si `elegirMotor` no da un motor en `ok`.
//
// NUNCA se apuntan en registro.log las preguntas, las respuestas ni los nombres de los personajes: solo ids de mensaje,
// estados, tipos de error y tiempos. Nada se borra: estado.json se reescribe con temporal y renombre, y uno roto va a la
// cuarentena de datos.
import * as fsReal from 'node:fs';
import { join } from 'node:path';
import { leerTrama, crearReunidor } from './franja/mensajes.mjs';
import { prepararTurno } from './contexto.mjs';
import { leerGuiaRutas } from './guiasAddon.mjs';
import { misionApiParaMensaje } from './comercio/misiones-api.mjs';
import { SISTEMA, construirEntrada } from './prompt.mjs';
import { procesarRespuesta, renderizar, direccionesWeb } from './respuesta.mjs';
import { comprobarGuiaNueva, guiasDeRuta, crearComprobadorWeb } from './rutaIA.mjs';
import { expandirGuia, pedidoValido } from './guiaBiblioteca.mjs';
import { puntoDeMarca } from './herramientas/marcas.mjs';
import { crearLectorGuias } from './herramientas/fuentes.mjs';
import { obtenerPagina, urlDePagina } from './actualizar/red.mjs';
import { normal } from './biblioteca/texto.mjs';
import { CARPETA_GUIAS } from './biblioteca/indice.mjs';
import { CARPETA_ENLACES, textoDePagina } from './biblioteca/enlaces.mjs';
import { construirRutaZona, resolverZona } from './rutaZona.mjs';
import * as motorReal from './motor.mjs';
import { MOTORES, ordenMotoresDe } from './motor.mjs';
import { comprobar as comprobarAgy, resolverAgy } from './agy.mjs';
import { comprobar as comprobarT3, resolverT3 } from './t3.mjs';
import { comprobar as comprobarClaude, resolverClaude } from './claude.mjs';
import { comprobar as comprobarCodex, resolverCodex } from './codex.mjs';
import { tablaBuzon, escribirRanuras, escribirAtomico, aLuaSeguro, RANURAS, MAX_REGISTROS, MAX_RECIBIDOS } from './buzon.mjs';
import { textoHerramientas, textoGuiaNueva } from './textos.mjs';
import { textoErrorMotor, textoDetalleMotor } from './textos-motores.mjs';
import { leerMisGuias, hablaDeGuias } from './misguias.mjs';
import { NOMBRE_SERVIDOR, HERRAMIENTAS, turnoDe, escribirTurno, asegurarMcpHerramientas, mcpCodex } from './herramientas/config.mjs';
import { carpetaDatos, leerConfig, sello } from './rutas.mjs';
import { TURNOS } from './historial.mjs';
import { log } from './registro.mjs';
const TURNOS_RECIENTES = 3; // las guías con pasos de cuántos turnos se recuerdan (por personaje)
export const MAX_COLA = 3; // mensajes a la vez (el que se contesta y los que esperan)
export const MEMORIA_ESTADOS_MS = 60_000;
export const RANURAS_POR_PUBLICACION = 16; // de r a r + 15
export const MAX_HISTORIAL_CARACTERES = 4000; // lo que ocupa como mucho el historial en la entrada de la IA
export const REINTENTO_BASE_MS = 60_000; // una base que no cargó se vuelve a pedir como mucho una vez por minuto
const ESTADOS = ['ok', 'sin_instalar', 'sin_sesion', 'sin_vincular', 'servidor_cerrado', 'pago_por_uso', 'desconocido'];
// Errores tras los que el turno siguiente vuelve a comprobar las cuentas aunque no hayan pasado 60 s.
const ERRORES_DE_CUENTA = new Set(['sin_instalar', 'sin_sesion', 'sin_vincular', 'servidor_cerrado', 'pago_por_uso', 'desconocido', 'sin_motor']);
const MAX_VISTOS = 1000;
// T3 (B2, 17-nov: el tramo 2 se perdía en unas horas): los tramos pendientes de una guía duran hasta que se abre otra
// guía pedida; esto es solo un seguro de unos 7 días (antes, 6 h como el latido).
export const TRAMOS_CADUCAN_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PAGINAS_WEB = 3; // páginas que se miran por respuesta
export const TIEMPO_PAGINA_MS = 15_000; // cada una
const CABECERA_COPIA = /^#\s*Direcci[oó]n\s*:\s*(.+)$/i; // la primera línea de una copia de guias\enlaces
// Tarea 20: «sigue» y compañía, sin tildes, mayúsculas ni signos.
const SIGUES = new Set(['sigue', 'siguiente', 'siguiente tramo', 'continua', 'continue', 'next']);
/** ¿El mensaje solo pide el tramo siguiente? («sigue», «siguiente», «siguiente tramo», «continúa», «continue», «next») */
export const esSigue = (texto) => typeof texto === 'string' && SIGUES.has(normal(texto));
// R2: el jugador pide una guía o una ruta (o llegar a un sitio). Sobre el texto ya pasado por `normal`.
const PIDE_GUIA = /\b(?:crea|creame|hazme|haz|dame|ponme|quiero|make|create|give me)\b(?: [a-z0-9]+){0,3}? (?:guia|guias|ruta|rutas|route|routes|guide|guides)\b/;
const PIDE_IR = /\b(?:quiero (?:llegar|ir) a|llevame a|how do i get to|take me to)\b/;
/** ¿El mensaje pide una guía o una ruta? (es y en; entonces la guía de la app se abre sola en el juego) */
export function pideGuia(texto) {
    if (typeof texto !== 'string')
        return false;
    const t = normal(texto);
    return PIDE_GUIA.test(t) || PIDE_IR.test(t);
}
/**
 * T3 (B5): en qué parte va la guía de la IA con esta `clave` (la que manda el addon) y cuántas puede traer aún «sigue»,
 * con los pendientes `p` del personaje -> {i, n, pendientes} | null (una guía que no es de la IA). Si los pendientes son
 * de esa misma guía (su `clave`, la de la última parte mandada), de ellos; la continuación de una guía de la biblioteca
 * cuenta como una parte pendiente más, también en `n` (ronda 1, M7). Una entrada vieja sin `clave` vale si su `mandados`
 * es el «i» de la clave o, sin «i de n», si solo se mandó una. Si no, el «i de n» de la clave (o 1 de 1) y ninguna.
 */
export function tramoDePendientes(clave, p) {
    if (typeof clave !== 'string' || !clave.startsWith('IA\\'))
        return null;
    const m = /, (\d+) de (\d+)\)$/.exec(clave);
    const vieja = p?.clave === undefined && (m ? Number(m[1]) === p?.mandados : p?.mandados === 1);
    if (p && Array.isArray(p.guias) && (p.clave === clave || vieja)) {
        const pendientes = p.guias.length + (p.biblioteca?.sigue ? 1 : 0);
        return { i: p.mandados, n: p.mandados + pendientes, pendientes };
    }
    return m ? { i: Number(m[1]), n: Number(m[2]), pendientes: 0 } : { i: 1, n: 1, pendientes: 0 };
}
// Ronda 1 (I1): para la red S2 (una `ruta` no pedida con la guía a medias sale como pines), ¿pide el mensaje una ruta, una
// guía o llegar a un sitio? Más ancho que pideGuia (que solo decide si una rutaZona se abre sola): cualquier mensaje que
// nombre una ruta o una guía, y las formas corrientes de pedir que le lleven («llévame», «cómo llego», «guíame»,
// «márcame», «hazme», «necesito llegar», «dónde entrego», «a dónde tengo que ir», «how do I get», «where do I», «route
// me», «take me», «show me the way»…). Sobre el texto ya pasado por `normal`. «¿Por dónde voy?» (cómo va su guía) no.
const PIDE_RUTA = new RegExp('\\b(?:rutas?|routes?|guias?|guides?|llevame|guiame|marcame|hazme|necesito (?:llegar|ir)'
    + '|como (?:llego|voy|se llega|se va)|(?:a )?donde (?:entrego|entregar|tengo que (?:ir|entregar)|debo ir)'
    + '|how do i (?:get|go|reach)|where do i|route me|take me|show me the way|guide me|lead me)\\b');
/** ¿Pide el mensaje una ruta, una guía o llegar a un sitio? (es y en; la red S2 no actúa entonces) */
export function pideRuta(texto) {
    if (typeof texto !== 'string')
        return false;
    return pideGuia(texto) || PIDE_RUTA.test(normal(texto));
}
// La dirección de una página sin lo que no la distingue (#fragmento, barra final, http), como en rutaIA.mjs; null si
// no es una página pública.
function clavePagina(url) {
    const u = urlDePeticion(url);
    return u === null ? null : u.replace(/\/+$/, '');
}
// El personaje del turno para la base (como construirRutaZona): facción, raza, clase en mayúsculas y nivel.
function personajeDe(datosTurno) {
    const p = datosTurno?.datos?.personaje ?? {};
    return { faccion: p.faccion, raza: p.raza, clase: typeof p.clase === 'string' ? p.clase.toUpperCase() : undefined, nivel: p.nivel };
}
// La dirección que se pide: sin #fragmento y normalizada por urlDePagina (null si no es una página pública).
const urlDePeticion = (url) => (typeof url === 'string' ? urlDePagina(url.replace(/#.*$/s, '')) : null);
/** La r de una trama (la siguiente ranura del addon) acotada a 1…RANURAS (20); lo que no es un entero vale 1. */
export function acotarRanura(r) {
    if (!Number.isInteger(r))
        return 1;
    return Math.min(Math.max(r, 1), RANURAS);
}
/**
 * Las rutas de agy, t3, claude y codex, resueltas una vez por proceso (where.exe es lento) y vueltas a buscar si el
 * archivo ya no existe o si cambia la ruta configurada (o al llamar a `invalidar()`).
 */
export function crearProgramas({ resolvedores = {
    agy: (config, env) => resolverAgy({ config, env }),
    t3: (config, env) => resolverT3({ config, env }),
    claude: (config, env) => {
        const ruta = typeof config?.claude?.ruta === 'string' ? config.claude.ruta.trim() : '';
        const e = ruta && !env?.SNF_CLAUDE ? { ...(env || process.env), SNF_CLAUDE: ruta } : (env || process.env);
        return resolverClaude({ env: e });
    },
    codex: (config, env) => {
        const ruta = typeof config?.codex?.ruta === 'string' ? config.codex.ruta.trim() : '';
        const e = ruta && !env?.SNF_CODEX ? { ...(env || process.env), SNF_CODEX: ruta } : (env || process.env);
        return resolverCodex({ env: e });
    },
}, existe = fsReal.existsSync, obtenerConfig = () => undefined, obtenerEnv = () => process.env, } = {}) {
    const memoria = {};
    const firmaDe = (nombre, config, env) => {
        const rutaCfg = typeof config?.[nombre]?.ruta === 'string' ? config[nombre].ruta.trim() : '';
        const envVar = env?.[`SNF_${nombre.toUpperCase()}`] || '';
        return `${envVar}\0${rutaCfg}`;
    };
    const dar = (nombre, configArg) => {
        const fn = resolvedores?.[nombre];
        if (typeof fn !== 'function')
            return null;
        const cfg = configArg !== undefined ? configArg : obtenerConfig();
        const env = obtenerEnv();
        const firma = firmaDe(nombre, cfg, env);
        const c = memoria[nombre];
        if (c && c.firma === firma && c.prog && existe(c.prog.ruta))
            return c.prog;
        const nuevo = fn(cfg, env);
        if (nuevo)
            memoria[nombre] = { prog: nuevo, firma };
        else
            delete memoria[nombre];
        return nuevo || null;
    };
    return {
        invalidar(nombre) {
            if (nombre)
                delete memoria[nombre];
            else
                for (const k of Object.keys(memoria))
                    delete memoria[k];
        },
        get agy() {
            return dar('agy');
        },
        get t3() {
            return dar('t3');
        },
        get claude() {
            return dar('claude');
        },
        get codex() {
            return dar('codex');
        },
    };
}
/** Quita las líneas más viejas del historial hasta que sus textos ocupen ≤ `max` caracteres. */
export function recortarHistorial(lineas, max = MAX_HISTORIAL_CARACTERES) {
    const salida = [...lineas];
    let total = salida.reduce((n, l) => n + (typeof l?.texto === 'string' ? l.texto.length : 0), 0);
    while (salida.length > 0 && total > max)
        total -= salida.shift().texto?.length ?? 0;
    return salida;
}
/** recibidos[pj] = id por recencia: se borra y se vuelve a poner, y el tope de `max` conserva los más recientes. */
export function apuntarRecibido(recibidos, pj, id, max = MAX_RECIBIDOS) {
    delete recibidos[pj];
    recibidos[pj] = id;
    const claves = Object.keys(recibidos);
    for (let i = 0; i < claves.length - max; i++)
        delete recibidos[claves[i]];
    return recibidos;
}
const estadoDe = (estados, motor) => {
    const e = estados && typeof estados === 'object' && Object.hasOwn(estados, motor) ? estados[motor] : undefined;
    const s = e && typeof e === 'object' ? e.estado : undefined;
    return ESTADOS.includes(s) ? s : 'desconocido';
};
const motivoDe = (estados, motor) => {
    const e = estados && typeof estados === 'object' ? estados[motor] : undefined;
    return e && typeof e === 'object' && typeof e.motivo === 'string' ? e.motivo : '';
};
const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
// Copia sin nulos, sin valores no finitos ni funciones: lo que queda se puede pasar a Lua (aLuaSeguro).
function limpio(v) {
    if (Array.isArray(v))
        return v.map(limpio).filter((x) => x !== undefined);
    if (v && typeof v === 'object') {
        const salida = {};
        for (const [k, x] of Object.entries(v)) {
            const y = limpio(x);
            if (y !== undefined)
                salida[k] = y;
        }
        return salida;
    }
    if (typeof v === 'string' || typeof v === 'boolean')
        return v;
    if (typeof v === 'number' && Number.isFinite(v))
        return v;
    return undefined;
}
// El n del id «<sesión>-<n>» (null si no lo tiene).
function numeroDe(id) {
    const m = /-(\d{1,9})$/.exec(String(id));
    return m ? Number(m[1]) : null;
}
export function crearNucleo({ base, addonsDir, timbres, historial, datos = carpetaDatos(), reloj, motor = motorReal, comprobar, programas, modulos, config, tiempoMax, raizVolumen, fs = fsReal, misionesApi, comercioDatos = async () => null, carpetaBase = null, herramientas = false, obtener = obtenerPagina, env, } = {}) {
    const ahora = typeof reloj === 'function' ? reloj : reloj && typeof reloj.ahora === 'function' ? () => reloj.ahora() : Date.now;
    const envEfectivo = () => ({ ...(env || process.env), SNF_DATOS: datos });
    const leerLaConfig = () => {
        try {
            const c = typeof config === 'function' ? config() : config !== undefined ? config : leerConfig(envEfectivo());
            return c && typeof c === 'object' ? c : {};
        }
        catch {
            return {};
        }
    };
    const programasDe = programas || crearProgramas({ obtenerConfig: leerLaConfig, obtenerEnv: envEfectivo });
    const comprobadores = comprobar || {
        agy: () => comprobarAgy(programasDe.agy, { env: envEfectivo() }),
        t3: () => {
            const cfg = leerLaConfig();
            return comprobarT3(programasDe.t3, { configT3: cfg?.t3, env: envEfectivo() });
        },
        claude: () => comprobarClaude(programasDe.claude, { env: envEfectivo() }),
        codex: () => comprobarCodex(programasDe.codex, { env: envEfectivo() }),
    };
    // La base: una promesa (o la base ya cargada) o una función que la carga. Si no carga, cada turno lo dice con «fallo»;
    // con una función se vuelve a pedir en un turno posterior, como mucho una vez por minuto.
    let baseLista = null;
    let baseFalloCuando = -Infinity;
    const pedirBase = () => {
        let p;
        try {
            p = Promise.resolve(typeof base === 'function' ? base() : base);
        }
        catch (e) {
            p = Promise.reject(e); // una función que lanza en el acto no rompe crearNucleo
        }
        p.catch(() => {
            baseFalloCuando = ahora();
        }); // no es un rechazo sin atender
        return p;
    };
    baseLista = pedirBase();
    async function obtenerBase() {
        try {
            return await baseLista;
        }
        catch (e) {
            if (typeof base !== 'function' || ahora() - baseFalloCuando < REINTENTO_BASE_MS)
                throw e;
            log('aviso', 'la base no cargó: se vuelve a pedir');
            baseLista = pedirBase();
            return baseLista;
        }
    }
    // Tarea 13, ronda 1: tras actualizar los datos de misiones. La base que hay sigue en uso hasta que la nueva carga.
    async function recargarBase() {
        if (typeof base !== 'function')
            return false;
        let p;
        try {
            p = Promise.resolve(base());
        }
        catch (e) {
            p = Promise.reject(e);
        }
        try {
            await p;
        }
        catch (e) {
            log('aviso', `la base nueva no cargó (${e?.code || e?.name || 'Error'}): se sigue con la anterior`);
            return false;
        }
        baseLista = p;
        log('info', 'la base se ha vuelto a cargar');
        return true;
    }
    const rutaEstado = join(datos, 'estado.json');
    const guardado = leerEstado();
    const reunidor = crearReunidor({ ahora });
    const vistos = new Map(); // «pj|id» ya admitidos en esta ejecución
    // 2.ª ronda: pj -> [[claves de las guías que entraron con pasos en un turno], …] de los últimos turnos (en memoria;
    // «nueva» lo borra).
    const guiasRecientes = new Map();
    // 17-nov: los personajes cuyo addon dijo que no pudo leer los talentos (se apunta una vez por personaje y sesión).
    const talentosAvisados = new Set();
    // Tarea 20: pj -> {guias, mandados, cuando, biblioteca?}: los tramos de la guía de la IA que aún no se han mandado.
    const rutaPendientes = join(datos, 'tramos-pendientes.json');
    let cadenaPendientes = Promise.resolve();
    let pendientesSucios = false; // al cargar se descartó alguna entrada (mala o caducada): se vuelve a guardar
    const tramosPendientes = leerPendientes();
    if (pendientesSucios)
        guardarPendientes();
    // Tarea 20: el lector de la biblioteca (los pasos de las marcas G:… y las misiones de las guías), con la base y el
    // idioma del turno en curso.
    let baseDelLector = null;
    let idiomaDelLector = 'es';
    const lector = crearLectorGuias({ datos, fs, base: () => baseDelLector, idioma: () => idiomaDelLector });
    const oyentes = new Set();
    let rUltima = null; // la r del último mensaje (null hasta el primero de esta ejecución)
    let pendientes = 0;
    let cadenaTurnos = Promise.resolve();
    let cadenaPublicar = Promise.resolve();
    let publicaciones = 0;
    let estados = null;
    let estadosCuando = -Infinity;
    let reComprobar = true;
    timbres?.empezarVida?.();
    // ---------- estado.json ----------
    function vacio() {
        return { seq: 0, recibidos: {}, registros: [] };
    }
    // Aparta un archivo a datos/cuarentena/<sello>/ (renombrando: nunca se borra).
    function apartar(origen, nombre) {
        const base_ = join(datos, 'cuarentena');
        fs.mkdirSync(base_, { recursive: true });
        for (let i = 0;; i++) {
            const dir = join(base_, i === 0 ? sello() : `${sello()}-${i}`);
            try {
                fs.mkdirSync(dir);
            }
            catch (e) {
                if (e.code === 'EEXIST' && i < 50)
                    continue;
                throw e;
            }
            fs.renameSync(origen, join(dir, nombre));
            return;
        }
    }
    function leerEstado() {
        let texto;
        try {
            texto = fs.readFileSync(rutaEstado, 'utf8');
        }
        catch {
            return vacio();
        }
        try {
            const j = JSON.parse(texto);
            if (!j || typeof j !== 'object' || Array.isArray(j))
                throw new Error('no es un objeto');
            const e = vacio();
            e.seq = entero(j.seq);
            if (j.recibidos && typeof j.recibidos === 'object' && !Array.isArray(j.recibidos)) {
                for (const [pj, id] of Object.entries(j.recibidos))
                    if (typeof id === 'string')
                        e.recibidos[pj] = id;
            }
            if (Array.isArray(j.registros)) {
                e.registros = j.registros.filter((r) => r && typeof r === 'object' && Number.isInteger(r.seq)).map(limpio).slice(-MAX_REGISTROS);
            }
            return e;
        }
        catch {
            try {
                apartar(rutaEstado, 'estado.json');
                log('aviso', 'estado.json roto: apartado a la cuarentena; se empieza de cero');
            }
            catch {
                log('error', 'estado.json roto y no se pudo apartar');
            }
            return vacio();
        }
    }
    async function guardarEstado() {
        fs.mkdirSync(datos, { recursive: true });
        const contenido = JSON.stringify({ seq: guardado.seq, recibidos: guardado.recibidos, registros: guardado.registros });
        await escribirAtomico(fs, rutaEstado, contenido, { mover: (origen, nombre) => apartar(origen, nombre) });
    }
    // ---------- tramos-pendientes.json ----------
    // Ronda 2 (decisión 3): {version: 1, pjs: {pj: {guias, mandados, cuando, biblioteca?}}}. Al arrancar se cargan los que no
    // han caducado; un archivo que no se puede leer (o con otra forma) va entero a la cuarentena de datos, como latido.json.
    // Ronda 3 (m4): una entrada mala (o caducada) se descarta sola y las demás se quedan. Cada cambio se guarda entero (en
    // fila: la última escritura deja lo más nuevo).
    function leerPendientes() {
        const salida = new Map();
        let texto;
        try {
            texto = fs.readFileSync(rutaPendientes, 'utf8');
        }
        catch {
            return salida;
        }
        try {
            const j = JSON.parse(texto);
            if (!j || typeof j !== 'object' || j.version !== 1 || !j.pjs || typeof j.pjs !== 'object' || Array.isArray(j.pjs))
                throw new Error('otra forma');
            let malas = 0;
            for (const [pj, p] of Object.entries(j.pjs)) {
                if (!entradaBien(p)) {
                    malas++;
                    continue;
                }
                const edad = ahora() - p.cuando;
                if (edad >= 0 && edad <= TRAMOS_CADUCAN_MS)
                    salida.set(pj, p);
                else
                    pendientesSucios = true;
            }
            if (malas > 0) {
                pendientesSucios = true;
                log('aviso', `tramos-pendientes.json: ${malas} entradas que no valen, descartadas`);
            }
            return salida;
        }
        catch {
            try {
                apartar(rutaPendientes, 'tramos-pendientes.json');
                log('aviso', 'tramos-pendientes.json roto: apartado a la cuarentena');
            }
            catch {
                log('error', 'tramos-pendientes.json roto y no se pudo apartar');
            }
            return new Map();
        }
    }
    // La forma de una entrada: guías del addon (con clave y pasos con elementos), cuántos tramos se mandaron, su hora y, de
    // una guía de la biblioteca, el pedido con el que seguir. Sin guías solo si la guía de la biblioteca sigue.
    function entradaBien(p) {
        const guiaBien = (g) => g && typeof g === 'object' && typeof g.clave === 'string' && Array.isArray(g.pasos)
            && g.pasos.every((x) => x && Array.isArray(x.elementos));
        const b = p?.biblioteca;
        const bibBien = b === undefined || (b && typeof b === 'object' && typeof b.sigue === 'boolean'
            && pedidoValido({ guia: b.guia, desde: b.desde, ...(b.hasta !== undefined ? { hasta: b.hasta } : {}) }) !== null);
        return Boolean(p && typeof p === 'object' && Array.isArray(p.guias) && p.guias.every(guiaBien)
            && (p.guias.length > 0 || b?.sigue === true) && Number.isInteger(p.mandados) && p.mandados >= 0
            && Number.isFinite(p.cuando) && bibBien);
    }
    function guardarPendientes() {
        const contenido = JSON.stringify({ version: 1, pjs: Object.fromEntries(tramosPendientes) });
        cadenaPendientes = cadenaPendientes.then(async () => {
            fs.mkdirSync(datos, { recursive: true });
            await escribirAtomico(fs, rutaPendientes, contenido, { mover: (origen, nombre) => apartar(origen, nombre) });
        }).catch((e) => {
            log('aviso', `tramos-pendientes.json no se pudo guardar (${e?.code || e?.name || 'Error'})`);
        });
        return cadenaPendientes;
    }
    // Los pendientes de `pj` que no han caducado (los caducados se quitan), o null.
    function pendientesDe(pj) {
        const p = tramosPendientes.get(pj);
        if (!p)
            return null;
        if (!(ahora() - p.cuando <= TRAMOS_CADUCAN_MS)) {
            quitarPendientes(pj);
            return null;
        }
        return p;
    }
    function ponerPendientes(pj, p) {
        tramosPendientes.set(pj, p);
        guardarPendientes();
    }
    function quitarPendientes(pj) {
        if (tramosPendientes.delete(pj))
            guardarPendientes();
    }
    const pedidoDe = (bib) => ({ guia: bib.guia, desde: bib.desde, ...(bib.hasta !== undefined ? { hasta: bib.hasta } : {}) });
    // T3 (B5): en qué parte va la guía de la IA que tiene cargada `pj` (tramoDePendientes con sus pendientes vivos).
    const tramoDeLaGuia = (pj, clave) => tramoDePendientes(clave, typeof clave === 'string' && clave.startsWith('IA\\') ? pendientesDe(pj) : null);
    // ---------- estados de las cuentas ----------
    async function pedir(m) {
        if (typeof comprobadores[m] !== 'function')
            return { estado: 'sin_instalar' };
        try {
            const e = await comprobadores[m]();
            return e && typeof e === 'object' ? e : { estado: 'desconocido', motivo: 'no se pudo comprobar la cuenta' };
        }
        catch {
            return { estado: 'desconocido', motivo: 'no se pudo comprobar la cuenta' };
        }
    }
    async function estadosMotores() {
        const t = ahora();
        if (estados && !reComprobar && t - estadosCuando < MEMORIA_ESTADOS_MS)
            return estados;
        const resultados = await Promise.all(MOTORES.map(pedir));
        estados = Object.fromEntries(MOTORES.map((m, i) => [m, resultados[i]]));
        estadosCuando = t;
        reComprobar = false;
        log('info', `cuentas: ${MOTORES.map((m) => `${m} ${estadoDe(estados, m)}`).join(', ')}`);
        avisar();
        return estados;
    }
    // ---------- avisos a quien mira (la bandeja) ----------
    function estado(idioma = 'es') {
        let em = { motor: null, estado: 'desconocido', texto: '' };
        try {
            if (estados)
                em = motor.estadoMotor(leerLaConfig(), estados, idioma);
        }
        catch {
            // se queda en desconocido
        }
        const ultimo = guardado.registros.at(-1);
        return {
            motor: em.motor,
            estadoMotor: em.estado,
            texto: em.texto,
            estados: Object.fromEntries(MOTORES.map((m) => [m, estados ? estadoDe(estados, m) : 'desconocido'])),
            enCola: pendientes,
            seq: guardado.seq,
            publicaciones,
            ultimo: ultimo ? { msg: ultimo.msg, t: ultimo.t, tipo: ultimo.tipo } : null,
        };
    }
    function avisar() {
        if (oyentes.size === 0)
            return;
        const e = estado();
        for (const fn of oyentes) {
            try {
                fn(e);
            }
            catch {
                // un oyente roto no para al núcleo
            }
        }
    }
    function alCambiar(fn) {
        oyentes.add(fn);
        return () => oyentes.delete(fn);
    }
    // ---------- publicar ----------
    function tocar(nombre) {
        if (!timbres)
            return Promise.resolve(false);
        try {
            return Promise.resolve(timbres.tocar(nombre)).catch((e) => {
                log('aviso', `timbre ${nombre}: ${e?.code || 'ERROR'}`);
                return false;
            });
        }
        catch (e) {
            log('aviso', `timbre ${nombre}: ${e?.code || 'ERROR'}`);
            return Promise.resolve(false);
        }
    }
    function nombreModeloDefecto(activo, cfg, info, catalogo) {
        if (activo === 'agy' || activo === 'claude' || activo === 'codex') {
            const mod = typeof cfg?.[activo]?.modelo === 'string' ? cfg[activo].modelo.trim() : '';
            if (!mod)
                return null;
            const encontrado = catalogo.find((m) => m.id === mod);
            return encontrado ? encontrado.nombre : mod;
        }
        if (activo === 't3') {
            const prov = typeof cfg?.t3?.proveedor === 'string' ? cfg.t3.proveedor.trim() : '';
            const mod = typeof cfg?.t3?.modelo === 'string' ? cfg.t3.modelo.trim() : '';
            if (!prov && !mod)
                return null;
            if (prov && mod) {
                const clave = `${prov}/${mod}`;
                const encontrado = catalogo.find((m) => m.id === clave);
                if (encontrado)
                    return encontrado.nombre;
                const sub = Array.isArray(info?.suscripciones) ? info.suscripciones.find((s) => s && s.id === prov) : null;
                return sub?.nombre ? `${sub.nombre} · ${mod}` : clave;
            }
            if (prov) {
                const sub = Array.isArray(info?.suscripciones) ? info.suscripciones.find((s) => s && s.id === prov) : null;
                if (sub) {
                    const modelosSub = Array.isArray(sub.modelos) ? sub.modelos : [];
                    const def = modelosSub.find((m) => m?.porDefecto) || modelosSub[0];
                    return def ? `${sub.nombre || prov} · ${def.nombre || def.id}` : (sub.nombre || prov);
                }
                return prov;
            }
            const porSufijo = catalogo.find((m) => m.id.endsWith(`/${mod}`));
            return porSufijo ? porSufijo.nombre : mod;
        }
        return null;
    }
    // Cabecera del buzón: `motor` es un ESTADO (el addon lo lee así) y `motorNombre` el motor.
    //   agy, t3, claude, codex   el estado de cada uno
    //   motor                    'ok' si hay uno listo; con un motor forzado, su estado; en auto sin ninguno en ok, el del
    //                            primer motor instalado (o 'sin_instalar' si ninguno lo está)
    //   motorNombre              'agy' | 't3' | 'claude' | 'codex' (el que se usa, o el forzado); sin él si no hay ninguno
    //   modelosMotor, modelos, modeloDefectoNombre  catálogo activo para cualquiera de los 4 motores (si tiene catalogoModelos)
    function cabecera() {
        const cfg = leerLaConfig();
        const c = {
            agy: estadoDe(estados, 'agy'),
            t3: estadoDe(estados, 't3'),
            claude: estadoDe(estados, 'claude'),
            codex: estadoDe(estados, 'codex'),
        };
        let e = { error: 'sin_motor' };
        try {
            if (estados)
                e = motor.elegirMotor(cfg, estados) || e;
        }
        catch {
            // sin elección
        }
        if (!e.error) {
            c.motor = 'ok';
            c.motorNombre = e.motor;
        }
        else if (MOTORES.includes(e.motor)) {
            c.motor = estadoDe(estados, e.motor);
            c.motorNombre = e.motor;
        }
        else {
            const instalado = MOTORES.find((m) => c[m] !== 'sin_instalar');
            c.motor = instalado ? c[instalado] : 'sin_instalar';
        }
        const activo = c.motorNombre;
        if (MOTORES.includes(activo)) {
            const info = estados && typeof estados === 'object' && Object.hasOwn(estados, activo) ? estados[activo] : null;
            const crudo = Array.isArray(info?.catalogoModelos) ? info.catalogoModelos : [];
            const catalogo = crudo
                .filter((m) => m && typeof m.id === 'string' && m.id.trim() !== '')
                .map((m) => ({
                id: m.id.trim(),
                nombre: typeof m.nombre === 'string' && m.nombre.trim() ? m.nombre.trim() : m.id.trim(),
            }));
            if (catalogo.length > 0) {
                c.modelosMotor = activo;
                c.modelos = catalogo.slice(0, 30);
                const defNombre = nombreModeloDefecto(activo, cfg, info, catalogo);
                if (defNombre)
                    c.modeloDefectoNombre = defNombre;
            }
        }
        return c;
    }
    // Un registro de error en lugar de otro que no se puede pasar a Lua (mismo seq, pj y msg).
    const sustitutoDe = (r, idioma) => ({
        seq: r.seq, pj: typeof r.pj === 'string' ? r.pj : '', msg: typeof r.msg === 'string' ? r.msg : '', t: 'error', tipo: 'fallo',
        texto: renderizar(textoErrorMotor('fallo', textoDetalleMotor('interno', idioma), idioma)),
    });
    function textoBuzon(idioma) {
        const datosBuzon = {
            seq: guardado.seq, estado: cabecera(), recibidos: guardado.recibidos, registros: guardado.registros, idioma,
            ahora: Math.floor(ahora() / 1000),
        };
        try {
            return tablaBuzon(datosBuzon);
        }
        catch (e) {
            // Un registro que no se puede pasar a Lua (el último o uno anterior) no debe dejar al juego sin buzón: cada uno que
            // falle pasa a un error con su seq, pj y msg, y se vuelve a intentar.
            log('error', `buzón: no se pudo serializar (${e?.code || 'ERROR'})`);
            let cambiados = 0;
            guardado.registros = guardado.registros.map((r) => {
                try {
                    aLuaSeguro(r);
                    return r;
                }
                catch {
                    cambiados++;
                    return sustitutoDe(r, idioma);
                }
            });
            if (cambiados === 0)
                throw e;
            log('aviso', `buzón: ${cambiados} registros sustituidos por un error`);
            return tablaBuzon({ ...datosBuzon, registros: guardado.registros });
        }
    }
    // Los tramos de ranuras de una publicación: todas hasta el primer mensaje; después, de r a r+15. Con `primeras` (una
    // publicación de estado, sin mensaje), también de 1 a 16: tras reiniciar el juego o un /reload sin reiniciar la app,
    // el addon vuelve a empezar por la 1 y así no carga una ranura vieja. Los mensajes no lo usan: una ranura por mensaje.
    function tramos(primeras) {
        if (rUltima === null)
            return [[1, RANURAS]];
        const hasta = Math.min(rUltima + RANURAS_POR_PUBLICACION - 1, RANURAS);
        if (!primeras)
            return [[rUltima, hasta]];
        const finPrimeras = Math.min(RANURAS_POR_PUBLICACION, RANURAS);
        if (rUltima <= finPrimeras + 1)
            return [[1, Math.max(hasta, finPrimeras)]];
        return [[1, finPrimeras], [rUltima, hasta]];
    }
    // Guarda estado.json, escribe el buzón en sus ranuras y, si se pide, toca el timbre. En cadena: cada publicación se
    // arma con el estado de ese momento, así la última siempre lleva todo.
    function publicar({ conTimbre = true, idioma = 'es', primeras = false } = {}) {
        const hecho = cadenaPublicar.then(async () => {
            try {
                await guardarEstado();
            }
            catch (e) {
                log('error', `estado.json no se pudo guardar (${e?.code || 'ERROR'})`);
            }
            if (!addonsDir) {
                log('aviso', 'no hay carpeta de AddOns: el buzón no se publica');
                return { escritas: [], fallos: [], toque: Promise.resolve(false) };
            }
            const texto = textoBuzon(idioma);
            const r = { escritas: [], fallos: [] };
            for (const [desde, hasta] of tramos(primeras)) { // rUltima ya está acotada a 1…RANURAS
                const parte = await escribirRanuras(addonsDir, texto, { desde, hasta, raizVolumen, fs });
                r.escritas.push(...parte.escritas);
                r.fallos.push(...parte.fallos);
            }
            publicaciones++;
            if (r.fallos.length > 0) {
                log('aviso', `buzón: ${r.fallos.length} ranuras sin escribir (${[...new Set(r.fallos.map((f) => f.codigo))].join(', ')})`);
            }
            const conToque = conTimbre && r.escritas.length > 0;
            const toque = conToque ? tocar('timbre') : Promise.resolve(false);
            avisar();
            return { ...r, toque };
        });
        cadenaPublicar = hecho.catch((e) => {
            log('error', `buzón: no se pudo publicar (${e?.code || 'ERROR'})`);
        });
        return hecho;
    }
    // Pone el registro de un mensaje (con su seq) y empieza a publicarlo: {registro, publicado} (`publicado` acaba cuando
    // el buzón está escrito y lleva el `toque` del timbre, que dura su pulso).
    function registrar({ pj, id, c, idioma }, parcial) {
        const seq = Math.max(guardado.seq, entero(c)) + 1;
        // Todo texto que va al chat del juego sale de renderizar (la única capa que escapa los |): también los errores.
        const texto = parcial.t === 'error' && typeof parcial.texto === 'string' ? renderizar(parcial.texto) : parcial.texto;
        const registro = limpio({ seq, pj, msg: id, ...parcial, texto });
        guardado.seq = seq;
        guardado.registros = [...guardado.registros, registro].sort((a, b) => a.seq - b.seq).slice(-MAX_REGISTROS);
        log('info', `mensaje ${id}: registro ${seq} (${registro.t}${registro.tipo ? ` ${registro.tipo}` : ''})`);
        const publicado = publicar({ idioma }).catch(() => ({ toque: Promise.resolve(false) }));
        return { registro, publicado };
    }
    // Espera a que el buzón esté escrito y a que acaben los pulsos de sus timbres; da el registro.
    async function rematar({ registro, publicado }, toques) {
        const r = await publicado;
        await r.toque;
        await Promise.all(toques);
        avisar();
        return registro;
    }
    const terminar = (peticion, parcial, toques) => rematar(registrar(peticion, parcial), toques);
    // ---------- el turno ----------
    async function anadirHistorial(pj, t, texto) {
        if (!historial)
            return;
        try {
            await historial.anadir(pj, { t, texto });
        }
        catch (e) {
            log('aviso', `historial: no se pudo apuntar (${e?.code || 'ERROR'})`);
        }
    }
    // Las 12 últimas líneas (6 intercambios), recortadas por lo más viejo hasta ≤ 4.000 caracteres.
    function recientes(pj) {
        try {
            return historial ? recortarHistorial(historial.recientes(pj, TURNOS)) : [];
        }
        catch {
            return [];
        }
    }
    // Texto de P6 con el detalle (o el motivo) en el idioma del mensaje: lo que no se reconoce pasa al genérico.
    const textoDe = (tipo, detalle, idioma, m) => textoErrorMotor(tipo, textoDetalleMotor(detalle, idioma), idioma, m);
    // Sin motor en ok: el error que mejor explica qué pasa.
    function errorDeEleccion(eleccion, est, idioma) {
        if (eleccion.motor) {
            const m = eleccion.motor;
            return { tipo: eleccion.error, texto: textoDe(eleccion.error, motivoDe(est, m), idioma, m), motor: m };
        }
        const instalados = MOTORES.filter((m) => estadoDe(est, m) !== 'sin_instalar');
        if (instalados.length === 0)
            return { tipo: 'sin_instalar', texto: textoErrorMotor('sin_instalar', '', idioma, 'claude') };
        if (instalados.length === 1) {
            const m = instalados[0];
            const tipo = estadoDe(est, m);
            return { tipo, texto: textoDe(tipo, motivoDe(est, m), idioma, m), motor: m };
        }
        return { tipo: 'sin_motor', texto: textoErrorMotor('sin_motor', '', idioma) };
    }
    // Tarea 14 (revisión 1): el texto renderizado de la respuesta con el aviso entero en su última línea. El cuerpo se
    // recorta (con «…») si hace falta para que los dos quepan en los topes de renderizar. Tarea 20: el pie puede llevar
    // varias líneas de la app (el resumen de la guía, lo quitado y el aviso), todas enteras.
    function conPie(plano, notas) {
        const pie = renderizar(notas.join('\n'));
        if (!plano)
            return pie;
        const cuerpo = renderizar(plano, { reserva: { caracteres: pie.length + 1, bytes: Buffer.byteLength(pie, 'utf8') + 1 } });
        return `${cuerpo}\n${pie}`;
    }
    // Tarea 14: el aviso de una respuesta que llegó (null si no hace falta). Con Claude: 'sin_opciones' si esta versión no
    // puede; 'no_arrancaron' si el stream dice que nuestro servidor no quedó conectado y no se usó ninguna de nuestras
    // herramientas (sin dato, como en json, no se dice nada). Con Codex: 'codex' si el mensaje habla de guías.
    function avisoHerramientas(r, conHerramientas, texto) {
        if (r.motor !== 'claude' && r.motor !== 'codex')
            return null;
        if (r.motor === 'codex') {
            // 22-nov: Codex ya las usa; el aviso solo sale si esta vez no pudo y el mensaje iba de guías.
            if (conHerramientas && r.sinHerramientas !== true && r.mcpFallo !== true)
                return null;
            return hablaDeGuias(texto) ? 'codex' : null;
        }
        if (!conHerramientas)
            return null;
        if (r.sinHerramientas === true)
            return 'sin_opciones';
        const mcp = r.mcp && typeof r.mcp === 'object' ? r.mcp : null;
        // Revisión 1: un estado como «pending» no es un fallo si después se usó alguna de nuestras herramientas.
        const usadas = r.usadas && typeof r.usadas === 'object' ? r.usadas : {};
        if (HERRAMIENTAS.some((h) => Object.hasOwn(usadas, h) && usadas[h] > 0))
            return null;
        if (mcp && Object.hasOwn(mcp, NOMBRE_SERVIDOR) && mcp[NOMBRE_SERVIDOR] !== 'connected')
            return 'no_arrancaron';
        return null;
    }
    // ---------- tarea 20: la guía que crea la IA ----------
    // El siguiente tramo pendiente de `p` (los pendientes de `pj`, con alguno por mandar): {guia, plano, confirmar} (confirmar
    // lo da por mandado).
    function tramoPendiente(pj, p, idioma) {
        const i = p.mandados;
        const n = p.mandados + p.guias.length;
        const guia = p.guias[0];
        const sigue = p.biblioteca?.sigue === true;
        const desde = i + 1 >= n && sigue ? { desde: p.biblioteca.desde } : {};
        const plano = textoGuiaNueva('tramo', { i: i + 1, n, titulo: guia.titulo?.[idioma === 'en' ? 'en' : 'es'] ?? '', ...desde }, idioma);
        // Ronda 3 (m2): solo si siguen siendo estos pendientes (si entre medias se abrió otra guía, no se resucitan).
        const confirmar = () => {
            if (tramosPendientes.get(pj) !== p)
                return;
            if (i + 1 >= n && !sigue)
                quitarPendientes(pj);
            else
                ponerPendientes(pj, { ...p, guias: p.guias.slice(1), mandados: i + 1, cuando: ahora(), clave: guia.clave });
        };
        return { guia, plano, i, n, confirmar };
    }
    // Con tramos pendientes de `pj` que no han caducado, un «sigue» trae el siguiente (sin preguntar a la IA); si no, null.
    // Mandados todos, si eran de una guía de la biblioteca que sigue: {continuar, pendientes} (el pedido abrirGuia del resto;
    // ronda 3, m3: los pendientes se quitan cuando seguirLaGuia ha armado, no antes).
    function siguienteTramo(pj, texto, idioma, id) {
        const p = pendientesDe(pj);
        if (!p || !esSigue(texto))
            return null;
        if (p.guias.length === 0) {
            if (p.biblioteca?.sigue)
                return { continuar: pedidoDe(p.biblioteca), pendientes: p };
            quitarPendientes(pj);
            return null;
        }
        const t = tramoPendiente(pj, p, idioma);
        t.confirmar();
        log('info', `mensaje ${id}: guiaNueva: tramo ${t.i + 1} de ${t.n}, sin preguntar a la IA`);
        return { parcial: { t: 'respuesta', guiaIA: t.guia, abrirGuiaIA: true, texto: renderizar(t.plano) }, historia: [['jugador', texto], ['ia', t.plano]] };
    }
    // I1: un abrirGuia de la misma guía con el `desde` que guardaron los pendientes de una guía de la biblioteca (el
    // `siguiente` que dio abrir_guia) mientras queda alguno por mandar: el siguiente de ellos, con la forma de rutaDeLaIA;
    // si no, null. Ronda 3: el `hasta` del pedido no cuenta; si es otro que el de los pendientes, se ignora y la cuenta lo
    // dice (hastaIgnorado).
    function pendienteDeLaBiblioteca(pj, pedido, idioma, id) {
        const p = pendientesDe(pj);
        const bib = p?.biblioteca;
        if (!bib || p.guias.length === 0)
            return null;
        const grupo = (x) => lector.grupo(x)?.id ?? x;
        if (grupo(pedido.guia) !== grupo(bib.guia) || (pedido.desde ?? 1) !== bib.desde)
            return null;
        const hastaIgnorado = pedido.hasta !== undefined && pedido.hasta !== bib.hasta;
        const t = tramoPendiente(pj, p, idioma);
        const misiones = new Set(t.guia.pasos.flatMap((x) => x.elementos.map((e) => e.q).filter(Number.isInteger)));
        log('info', `mensaje ${id}: abrirGuia: tramo ${t.i + 1} de ${t.n} de los pendientes`);
        return {
            guia: t.guia, notas: [t.plano], confirmar: t.confirmar,
            cuenta: {
                tramos: t.n, tramo: t.i + 1, pasos: t.guia.pasos.length, misiones: misiones.size,
                quitados: { misiones: 0, puntos: 0, pasos: 0, tramos: 0, textos: 0 }, previas: 0, hasta: bib.desde - 1,
                ...(bib.sigue ? { siguiente: bib.desde } : {}), deOtraClase: 0, sinMision: 0, pendientes: t.n - t.i - 1,
                ...(hastaIgnorado ? { hastaIgnorado: true } : {}),
            },
        };
    }
    // Las copias de páginas guardadas en la biblioteca (guias\enlaces\*.txt) de las direcciones de `claves`: clave -> texto
    // (lo que va tras la cabecera). Lo que no se puede leer se salta.
    function copiasGuardadas(claves) {
        const salida = new Map();
        const carpeta = join(datos, CARPETA_GUIAS, CARPETA_ENLACES);
        let nombres;
        try {
            nombres = fs.readdirSync(carpeta).filter((x) => x.toLowerCase().endsWith('.txt')).sort();
        }
        catch {
            return salida;
        }
        for (const nombre of nombres) {
            if (salida.size === claves.size)
                break;
            try {
                const contenido = fs.readFileSync(join(carpeta, nombre), 'utf8');
                const m = CABECERA_COPIA.exec(contenido.split(/\r?\n/, 1)[0].trim());
                const clave = m ? clavePagina(m[1].trim()) : null;
                if (clave === null || !claves.has(clave) || salida.has(clave))
                    continue;
                const corte = /\r?\n\r?\n/.exec(contenido);
                salida.set(clave, corte ? contenido.slice(corte.index + corte[0].length) : '');
            }
            catch {
                // ilegible: se salta
            }
        }
        return salida;
    }
    // El texto de una página bajada ahora (15 s como mucho), o null si no se pudo.
    async function bajarPagina(url) {
        let reloj = null;
        try {
            const tope = new Promise((_, rechazar) => {
                reloj = setTimeout(() => rechazar(new Error('tiempo')), TIEMPO_PAGINA_MS);
            });
            const pagina = await Promise.race([Promise.resolve().then(() => obtener(url, { tiempoMax: TIEMPO_PAGINA_MS })), tope]);
            return textoDePagina(pagina);
        }
        catch {
            return null;
        }
        finally {
            clearTimeout(reloj);
        }
    }
    // R15: los textos DE VERDAD de las páginas de `urls` (las de los puntos `web` de la guía y, revisión final, las de los
    // `pinesWeb`: direccionesWeb de respuesta.mjs) que Claude leyó en esta pregunta (como mucho MAX_PAGINAS_WEB entre
    // todas): la copia de la biblioteca o, si no hay, la página bajada. -> {paginas: [{url, texto}], miradas}
    async function paginasDeVerdad(urls, leidas) {
        if (!Array.isArray(leidas) || leidas.length === 0)
            return { paginas: [], miradas: 0 };
        const deClaude = new Set(leidas.map((p) => clavePagina(p?.url)).filter((c) => c !== null));
        const elegidas = new Map(); // clave -> dirección que se pide
        for (const url of urls) {
            const clave = clavePagina(url);
            if (clave === null || !deClaude.has(clave) || elegidas.has(clave))
                continue;
            if (elegidas.size < MAX_PAGINAS_WEB)
                elegidas.set(clave, urlDePeticion(url));
        }
        if (elegidas.size === 0)
            return { paginas: [], miradas: 0 };
        const copias = copiasGuardadas(new Set(elegidas.keys()));
        const textos = await Promise.all([...elegidas].map(([clave, url]) => (copias.has(clave) ? copias.get(clave) : bajarPagina(url))));
        const paginas = [...elegidas.values()].map((url, i) => ({ url, texto: textos[i] })).filter((p) => typeof p.texto === 'string' && p.texto !== '');
        return { paginas, miradas: elegidas.size };
    }
    function misionesDeLaBiblioteca() {
        try {
            const s = lector.misionesBiblioteca();
            return s instanceof Set ? s : new Set();
        }
        catch {
            return new Set();
        }
    }
    // Las opciones de comprobarGuiaNueva con los datos del turno (las mismas para la guía de la IA y la de la biblioteca).
    // 16-nov: con el registro del turno (entero) y el mapa del jugador, para las previas que faltan.
    // Con `hechas` (las misiones de los pasos de antes de `desde` de una guía de la biblioteca, I3), esas cuentan como del
    // registro: hechas o en curso.
    function opcionesDeComprobar({ b, pjRuta, datosTurno, paginas, hechas = [] }) {
        datosTurno.misionesBiblioteca = misionesDeLaBiblioteca();
        const registro = hechas.length > 0 ? [...(Array.isArray(datosTurno.idsRegistro) ? datosTurno.idsRegistro : []), ...hechas] : datosTurno.idsRegistro;
        return {
            base: b, pj: pjRuta, puntos: datosTurno.puntos, puntoDeMarca: datosTurno.puntoDeMarca, paginas,
            misionesBiblioteca: datosTurno.misionesBiblioteca, resolverZona: datosTurno.resolverZona,
            registro, mapaJugador: datosTurno.datos?.lugar?.mapa,
            // 17-nov: las listas para entregar y las hechas no llevan pasos de objetivo (completarObjetivos de rutaIA.mjs).
            listas: datosTurno.idsListas, hechas,
        };
    }
    // La guía de la IA ya validada de forma -> {guia (el primer tramo) | null, notas: [líneas para el jugador], cuenta}.
    // Deja los demás tramos pendientes para «sigue». Con `biblioteca` (lo de expandirGuia: abrirGuia), la guía es de la
    // biblioteca: su línea va tras el resumen, la cuenta lleva hasta, siguiente, deOtraClase y sinMision, y lo que falta de
    // la guía (`continuar`) queda con los tramos pendientes.
    async function rutaDeLaIA(guiaNueva, { b, pj, pjRuta, datosTurno, idioma, id, webs, biblioteca = null }) {
        const { paginas, miradas } = webs;
        // 21-nov: el orden se afina solo en la ruta que escribe la IA (ordenRutaIA.mjs); la de la biblioteca va tal cual.
        const comprobada = comprobarGuiaNueva(guiaNueva, { ...opcionesDeComprobar({ b, pjRuta, datosTurno, paginas, hechas: biblioteca?.hechas ?? [] }), ordenar: !biblioteca });
        // R18: lo que cortó guiaNuevaValida junto con lo que quitó la comprobación.
        const cq = comprobada.quitados;
        const vq = guiaNueva.quitados ?? {};
        const quitados = {
            misiones: cq.misiones, puntos: cq.puntos + cq.web, pasos: cq.pasos + (vq.pasos ?? 0), tramos: vq.tramos ?? 0, textos: vq.textos ?? 0,
        };
        // El título viene con `|` duplicado (respuesta.mjs) y renderizar lo vuelve a duplicar: aquí va sencillo.
        const titulo = String(guiaNueva.titulo ?? '').replace(/\|\|/g, '|');
        const guias = comprobada.tramos.length > 0 ? guiasDeRuta(comprobada.tramos, { titulo, pj: pjRuta, base: b }) : [];
        const pasos = guias.reduce((s, g) => s + g.pasos.length, 0);
        const misiones = new Set(guias.flatMap((g) => g.pasos.flatMap((p) => p.elementos.map((e) => e.q).filter(Number.isInteger))));
        const total = quitados.misiones + quitados.puntos + quitados.pasos + quitados.tramos;
        const de = biblioteca ? `abrirGuia: hasta ${biblioteca.cuenta.hasta}, ` : 'guiaNueva: ';
        log('info', `mensaje ${id}: ${de}tramos ${guias.length}, pasos ${pasos}, quitados ${total}${miradas > 0 ? `, páginas ${paginas.length} de ${miradas}` : ''}`);
        const notas = [];
        if (guias.length === 0)
            notas.push(textoGuiaNueva('sin_pasos', {}, idioma));
        else {
            // Revisión final: cuántos puntos de la ruta entera salen de una página (su paso lo dice en la nota).
            const web = comprobada.tramos.reduce((s, t) => s + t.pasos.filter((p) => p.punto?.origen?.tipo === 'web').length, 0);
            notas.push(textoGuiaNueva('resumen', { titulo, pasos, misiones: misiones.size, tramo: 1, tramos: guias.length, web, pasosTramo: guias[0].pasos.length }, idioma));
            if (biblioteca)
                notas.push(textoGuiaNueva('biblioteca', { ...biblioteca.cuenta, partes: guias.length }, idioma));
        }
        const lineaQuitados = textoGuiaNueva('quitados', quitados, idioma);
        if (lineaQuitados)
            notas.push(lineaQuitados);
        // 16-nov: las previas que se metieron delante y las misiones quitadas porque su previa no se puede hacer, en una línea
        // al final (con los nombres de la base, sin controles).
        const nombre = (q) => String(b.nombre('quest', q, idioma) ?? `#${q}`).replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 60);
        const lineaPrevias = textoGuiaNueva('previas', {
            previas: guias.length > 0 ? comprobada.previas : 0,
            sinPrevia: (comprobada.sinPrevia ?? []).map((s) => ({ mision: nombre(s.q), previa: nombre(s.previa), motivo: s.motivo })),
        }, idioma);
        if (lineaPrevias)
            notas.push(lineaPrevias);
        // Una ruta nueva sustituye a la que hubiera a medias (al confirmar, M1). S6: una sin pasos no se publica y no toca la
        // de antes. Con una guía de la biblioteca, el pedido con el que seguir (el `siguiente` o, si cabe entera, el paso de
        // después de `hasta`) y si le queda algo.
        const bib = biblioteca && guias.length > 0 ? {
            ...pedidoDe(biblioteca.pedidoSiguiente), sigue: biblioteca.continuar !== null,
        } : null;
        const confirmar = () => {
            if (guias.length > 1 || bib?.sigue)
                ponerPendientes(pj, { guias: guias.slice(1), mandados: 1, cuando: ahora(), clave: guias[0].clave, ...(bib ? { biblioteca: bib } : {}) });
            else if (guias.length === 1)
                quitarPendientes(pj);
        };
        const deBiblioteca = biblioteca ? (({ total: _t, ...resto }) => resto)(biblioteca.cuenta) : {};
        const previas = guias.length > 0 ? comprobada.previas ?? 0 : 0;
        return {
            guia: guias[0] ?? null, notas, confirmar,
            cuenta: { tramos: guias.length, pasos, misiones: misiones.size, quitados, previas, ...deBiblioteca, ...(biblioteca ? { pendientes: Math.max(0, guias.length - 1) } : {}) },
        };
    }
    // abrirGuia (y abrir_guia de TATI): la guía de la biblioteca tal cual (guiaBiblioteca.mjs) y, después, como la guiaNueva
    // de la IA (rutaDeLaIA). Cada tramo, una guía del addon: expandirGuia los mide con la misma comprobación y guiasDeRuta.
    // -> lo de rutaDeLaIA; con un id que no está en la biblioteca, {guia: null, notas, cuenta: {error: 'guia_desconocida'}}.
    async function rutaDeLaBiblioteca(pedido, { b, pj, pjRuta, datosTurno, idioma, id }) {
        const opciones = opcionesDeComprobar({ b, pjRuta, datosTurno, paginas: null });
        // Cada medida con las misiones de antes de `desde` como hechas (I3), igual que la comprobación final.
        const cuantasGuias = (g, { hechas = [] } = {}) => {
            const c = comprobarGuiaNueva(g, hechas.length > 0 ? opcionesDeComprobar({ b, pjRuta, datosTurno, paginas: null, hechas }) : opciones);
            return c.tramos.length > 0 ? guiasDeRuta(c.tramos, { titulo: g.titulo, pj: pjRuta, base: b }).length : 0;
        };
        const mapaJugador = Number.isFinite(datosTurno.datos?.lugar?.mapa) ? datosTurno.datos.lugar.mapa : undefined;
        // Valen las mismas misiones que en la guiaNueva de la IA: las de la base o las de alguna guía de la biblioteca.
        const existe = (q) => b?.mision(q, pjRuta) !== undefined || opciones.misionesBiblioteca.has(q);
        const e = await expandirGuia(pedido, { lector, base: b, pj: pjRuta, idioma, mapaJugador, existe, cuantasGuias });
        if (e.error) {
            log('aviso', `mensaje ${id}: abrirGuia: ${e.error}`);
            return { guia: null, notas: [textoGuiaNueva('guia_desconocida', {}, idioma)], cuenta: { error: e.error }, confirmar: () => { } };
        }
        if (!e.guiaNueva) {
            log('info', `mensaje ${id}: abrirGuia: sin pasos`);
            const { total: _t, ...resto } = e.cuenta;
            return {
                guia: null, notas: [textoGuiaNueva('sin_pasos', {}, idioma)], confirmar: () => { },
                cuenta: { tramos: 0, pasos: 0, misiones: 0, quitados: { misiones: 0, puntos: 0, pasos: 0, tramos: 0, textos: 0 }, previas: 0, pendientes: 0, ...resto },
            };
        }
        return rutaDeLaIA(e.guiaNueva, { b, pj, pjRuta, datosTurno, idioma, id, webs: { paginas: [], miradas: 0 }, biblioteca: e });
    }
    // S4: los datos de un turno (sacados de turno() sin cambiarlos): prepararTurno con la API de misiones, el comercio, las
    // guías propias y las del addon y las recientes de `pj`; las zonas y las marcas de origen. Con `recordar` (un turno del
    // jugador; no las acciones de TATI), el turno cuenta para las guías recientes de `pj`. -> {datosTurno, pjRuta}
    async function datosDelTurno(b, { pj, id, mensaje, idioma, recordar }) {
        // 13-nov: la búsqueda en la API es asíncrona y prepararTurno no: se hace antes y se le pasa el resultado.
        const misionApi = await misionApiParaMensaje(misionesApi, b, { ...mensaje, idioma });
        // Tarea 15: la fuente de los datos de comercio (inyectada; si falla, el turno sigue sin comercio).
        let comercio = null;
        try {
            comercio = await comercioDatos({ ...mensaje, idioma });
        }
        catch {
            log('aviso', `mensaje ${id}: sin datos de comercio (la fuente falló)`);
        }
        // 15-nov: las guías propias del jugador (SnetForever_MisGuias\mis-guias.lua, solo se lee; prepararTurno solo lo pide
        // si el mensaje habla de guías).
        const misGuias = () => leerMisGuias(addonsDir, { fs });
        // 2.ª ronda (en el juego): la guía elegida puede ser del propio addon (las de SnetForever_Rutas se leen del disco) y
        // las preguntas que siguen a la anterior vuelven a traer las guías de los últimos turnos de este personaje.
        const deAntes = [...new Set((guiasRecientes.get(pj) ?? []).flat())];
        const guiaAddon = (clave) => leerGuiaRutas(addonsDir, clave, { fs });
        // T3 (B5): la parte de su guía de la IA y cuántas trae aún «sigue» (datos.ruta.tramo).
        const tramo = tramoDeLaGuia(pj, mensaje?.ctx?.guia?.clave);
        const datosTurno = prepararTurno(b, mensaje, undefined, { misionApi, comercio, misGuias, guiaAddon, recientes: deAntes, tramo });
        // 17-nov (TATI decía «no puedo ver tus talentos» y no quedaba rastro): sin la pregunta ni el nombre del personaje.
        if (datosTurno.talentosFalta && !talentosAvisados.has(pj)) {
            talentosAvisados.add(pj);
            log('aviso', `mensaje ${id}: el addon no pudo leer los talentos`);
        }
        // Revisión: cada turno cuenta, aunque no traiga guías ([]), para que la memoria caduque a los TURNOS_RECIENTES.
        if (recordar)
            guiasRecientes.set(pj, [datosTurno.guiasConPasos, ...(guiasRecientes.get(pj) ?? [])].slice(0, TURNOS_RECIENTES));
        // 12-nov: los pines que la IA saca de internet llevan el nombre de la zona; la app la busca en la base.
        datosTurno.resolverZona = (zona) => resolverZona(b, zona, idioma);
        // Tarea 20: las marcas de origen (B:…, G:…) con la base, el personaje y su mapa, y los pasos de la biblioteca.
        const pjRuta = personajeDe(datosTurno);
        const mapaJugador = Number.isFinite(datosTurno.datos?.lugar?.mapa) ? datosTurno.datos.lugar.mapa : undefined;
        baseDelLector = b;
        idiomaDelLector = idioma;
        datosTurno.puntoDeMarca = (marca) => puntoDeMarca(marca, { base: b, pj: pjRuta, mapaJugador, idioma, pasoDeGuia: lector.pasoDeGuia });
        return { datosTurno, pjRuta };
    }
    async function armar({ b, pj, id, texto, idioma, datosTurno, pjRuta, textoIA, leidas, nombreMotor, aviso, diferir = false, redRuta = true }) {
        datosTurno.paginas = leidas; // las páginas que leyó (tarea 20); null si no se sabe
        // Revisión final: las páginas de verdad de los `web` de guiaNueva y de los `pinesWeb` (un solo cupo de 3), antes de
        // procesar: cada pin de internet pasa por la misma comprobación que un `web` (datosTurno.puntoDeWeb).
        const webs = await paginasDeVerdad(direccionesWeb(textoIA), datosTurno.paginas);
        datosTurno.puntoDeWeb = crearComprobadorWeb(webs.paginas, datosTurno.resolverZona);
        const res = procesarRespuesta(textoIA, datosTurno, idioma);
        let plano = res.texto;
        const parcial = { t: 'respuesta', ...(nombreMotor !== undefined ? { motor: nombreMotor } : {}) };
        // Tarea 20: las líneas de la app sobre la guía de la IA (van enteras al final del texto y al historial).
        const notasGuia = [];
        let ruta = null;
        const cambios = [];
        // abrirGuia gana sobre guiaNueva (respuesta.mjs ya ni la mira si el bloque trae abrirGuia). I1: si es el pedido con
        // el que siguen unos tramos pendientes, el siguiente de ellos.
        if (res.abrirGuia) {
            const g = pendienteDeLaBiblioteca(pj, res.abrirGuia, idioma, id) ?? await rutaDeLaBiblioteca(res.abrirGuia, { b, pj, pjRuta, datosTurno, idioma, id });
            ruta = g.cuenta;
            cambios.push(g.confirmar);
            if (g.guia) {
                parcial.guiaIA = g.guia;
                parcial.abrirGuiaIA = true; // el jugador la pidió: se abre sola
            }
            notasGuia.push(...g.notas);
        }
        else if (res.quitados.includes('abrirGuia')) {
            notasGuia.push(textoGuiaNueva('pedido_malo', {}, idioma));
        }
        else if (res.guiaNueva) {
            const g = await rutaDeLaIA(res.guiaNueva, { b, pj, pjRuta, datosTurno, idioma, id, webs });
            ruta = g.cuenta;
            cambios.push(g.confirmar);
            if (g.guia) {
                parcial.guiaIA = g.guia;
                parcial.abrirGuiaIA = true; // el jugador la pidió: se abre sola
            }
            notasGuia.push(...g.notas);
        }
        else if (res.quitados.includes('guiaNueva')) {
            notasGuia.push(textoGuiaNueva('sin_pasos', {}, idioma));
        }
        if (res.rutaZona && !res.guiaNueva && !res.abrirGuia) {
            // Revisión final (diseño §2): en una ruta que pidió el jugador no se quita nada por nivel ni por mazmorra.
            const pedida = pideGuia(texto);
            const rz = construirRutaZona(b, pedida ? { ...res.rutaZona, sinNivel: true, mazmorras: true } : res.rutaZona, datosTurno, idioma);
            if (rz.guia) {
                parcial.guiaIA = rz.guia;
                if (pedida)
                    parcial.abrirGuiaIA = true; // R2: solo si el jugador pidió una guía o una ruta
                // Otra guía que pidió (ronda 3, m1: solo la pedida): los tramos pendientes de la de antes ya no siguen.
                if (pedida)
                    cambios.push(() => quitarPendientes(pj));
            }
            if (rz.texto)
                plano = plano ? `${plano}\n\n${rz.texto}` : rz.texto;
        }
        // T3 (S2, 17-nov: una ruta improvisada se ponía delante de la guía que llevaba a medias): si el jugador no pide una
        // ruta ni llegar a un sitio (pideRuta, ronda 1: I1) y su guía cargada no está acabada (datos.ruta sin `fin`) o tiene
        // partes pendientes (las mismas que ve la IA: datos.ruta.tramo.pendientes, ronda 1: I3), la `ruta` sale como pines: se
        // marca en el mapa pero no se abre como guía, y el texto lo dice (M8). Ronda 1 (I2): no en las acciones de TATI
        // (`redRuta` false en armarRespuesta): allí manda su regla S1, porque la app no ve lo que pidió el jugador.
        const rutaCargada = datosTurno.datos?.ruta;
        if (redRuta && res.propuesta?.tipo === 'ruta' && !pideRuta(texto) && rutaCargada
            && (rutaCargada.fin !== true || (rutaCargada.tramo?.pendientes ?? 0) > 0)) {
            res.propuesta = { ...res.propuesta, tipo: 'pines', puntos: res.propuesta.puntos.map((p) => ({ ...p, seguir: false })) };
            notasGuia.push(textoGuiaNueva('ruta_en_pines', {}, idioma));
        }
        // El aviso de las herramientas solo va al juego: el historial guarda lo que dijo la IA.
        // Revisión 1: el aviso se renderiza aparte y el cuerpo deja su sitio bajo los topes, así llega siempre entero.
        // Tarea 20: igual que el resumen de la guía y lo quitado; el tope del cuerpo es solo para lo que escribió la IA.
        const pie = [...notasGuia, ...(aviso ? [textoHerramientas(aviso, idioma)] : [])];
        parcial.texto = pie.length > 0 ? conPie(plano, pie) : renderizar(plano);
        if (res.propuesta)
            parcial.propuesta = res.propuesta;
        if (res.marcas)
            parcial.marcas = res.marcas;
        // Dibujos de la IA en el mapa: el addon los pone sin pedir aceptar (mapa/dibujos.lua).
        if (res.dibujos)
            parcial.dibujos = res.dibujos;
        // Tarea 15: el grupo y la regla de comercio ya validados; el addon enseña [Aplicar] [Descartar].
        if (res.comercio)
            parcial.comercio = res.comercio;
        if (res.guia)
            parcial.guia = { clave: res.guia, titulo: datosTurno.guias.get(res.guia) };
        let hecho = false;
        const confirmar = () => {
            if (hecho)
                return;
            hecho = true;
            for (const c of cambios)
                c?.();
        };
        if (!diferir)
            confirmar();
        return {
            parcial, historia: [['jugador', texto], ['ia', [plano, ...notasGuia].filter(Boolean).join('\n\n')]], quitados: res.quitados, ruta,
            dibujos: res.cuentaDibujos ?? null, confirmar,
        };
    }
    // Un «sigue» tras el último tramo de una guía de la biblioteca que sigue: la abre desde el paso siguiente (el pedido
    // abrirGuia que guardaron los tramos pendientes), como si la IA hubiera contestado con ese bloque, sin preguntarle.
    async function seguirLaGuia({ pj, id, mensaje, idioma, texto, continuar, pendientes }) {
        const b = await obtenerBase();
        const { datosTurno, pjRuta } = await datosDelTurno(b, { pj, id, mensaje, idioma, recordar: true });
        log('info', `mensaje ${id}: abrirGuia: sigue desde el paso ${continuar.desde}, sin preguntar a la IA`);
        const textoIA = `\`\`\`snet\n${JSON.stringify({ abrirGuia: continuar })}\n\`\`\``;
        const { parcial, historia } = await armar({ b, pj, id, texto, idioma, datosTurno, pjRuta, textoIA, leidas: null, aviso: null });
        if (tramosPendientes.get(pj) === pendientes)
            quitarPendientes(pj);
        return { parcial, historia };
    }
    async function turno({ pj, id, mensaje, idioma }) {
        const t0 = ahora();
        const texto = typeof mensaje.texto === 'string' ? mensaje.texto : '';
        try {
            // Revisión: «nueva» borra también las guías recientes aquí, antes de cualquier salida temprana (sin motor, fallos).
            // Ronda 2 (decisión 3): los tramos pendientes no: siguen hasta otra guía o 7 días (T3).
            if (mensaje.nueva === true) {
                guiasRecientes.delete(pj);
                await anadirHistorial(pj, 'nueva', '');
            }
            // Tarea 20: con tramos pendientes, un «sigue» se contesta aquí, sin preguntar a la IA.
            const tramo = siguienteTramo(pj, texto, idioma, id);
            if (tramo?.continuar)
                return await seguirLaGuia({ pj, id, mensaje, idioma, texto, continuar: tramo.continuar, pendientes: tramo.pendientes });
            if (tramo)
                return tramo;
            const est = await estadosMotores();
            const cfg = leerLaConfig();
            const eleccion = motor.elegirMotor(cfg, est, mensaje.modelo);
            if (!eleccion || eleccion.error) {
                reComprobar = true;
                const e = errorDeEleccion(eleccion || {}, est, idioma);
                log('aviso', `mensaje ${id}: sin motor listo (${e.tipo})`);
                return { parcial: { t: 'error', tipo: e.tipo, texto: e.texto, motor: e.motor } };
            }
            const b = await obtenerBase();
            const { datosTurno, pjRuta } = await datosDelTurno(b, { pj, id, mensaje, idioma, recordar: true });
            // Tarea 14: el turno de las herramientas antes de preguntar (si no se puede, sin ellas). Con Claude, su mcp.json;
            // 22-nov: con Codex, el mismo servidor con solo las que leen. Si hay varios candidatos listos en modo auto, se
            // prepara lo propio de cada motor para que el respaldo no herede un objeto incompatible.
            const candidatos = MOTORES.includes(cfg?.motor)
                ? [eleccion.motor]
                : ordenMotoresDe(cfg).filter((m) => estadoDe(est, m) === 'ok');
            let conHerramientas = null;
            let aviso = null;
            const avisoPorMotor = {};
            if (herramientas === true && candidatos.some((m) => m === 'claude' || m === 'codex')) {
                try {
                    await escribirTurno(datos, turnoDe(mensaje, { carpetaBase }), { fs });
                    let paraClaude = null;
                    if (candidatos.includes('claude')) {
                        try {
                            paraClaude = { mcpConfig: asegurarMcpHerramientas(datos, { fs }), nombres: HERRAMIENTAS };
                        }
                        catch (e) {
                            avisoPorMotor.claude = 'no_arrancaron';
                            log('aviso', `mensaje ${id}: herramientas claude sin preparar (${e?.code || e?.name || 'Error'})`);
                        }
                    }
                    const paraCodex = candidatos.includes('codex') ? { mcp: mcpCodex(datos) } : null;
                    if (paraClaude || paraCodex) {
                        conHerramientas = { ...(paraClaude || {}), ...(paraCodex || {}) };
                    }
                }
                catch (e) {
                    avisoPorMotor.claude = 'no_arrancaron';
                    avisoPorMotor.codex = 'no_arrancaron';
                    log('aviso', `mensaje ${id}: herramientas sin preparar (${e?.code || e?.name || 'Error'})`);
                }
            }
            // Prueba B: solo si la pregunta va de verdad con las herramientas, la entrada lleva la línea que pide usarlas.
            const tieneHerramientas = (m) => (m === 'claude' ? Boolean(conHerramientas?.mcpConfig) : m === 'codex' ? Boolean(conHerramientas?.mcp) : false);
            const entradaCon = construirEntrada({ datos: datosTurno.datos, historial: recientes(pj), texto, herramientas: true });
            const entradaSin = construirEntrada({ datos: datosTurno.datos, historial: recientes(pj), texto, herramientas: false });
            const entrada = tieneHerramientas(eleccion.motor) ? entradaCon : entradaSin;
            const entradaDeMotor = (m) => (tieneHerramientas(m) ? entradaCon : entradaSin);
            const r = await motor.preguntar({
                config: cfg,
                estados: est,
                iaModelo: mensaje.modelo,
                sistema: SISTEMA,
                entrada,
                entradaDeMotor,
                nueva: mensaje.nueva === true,
                pj,
                env: envEfectivo(),
                tiempoMax,
                programas: programasDe,
                modulos,
                ...(conHerramientas ? { herramientas: conHerramientas } : {}),
            });
            if (!r || !r.ok) {
                const tipo = r?.tipo || 'fallo';
                const m = r?.motor || eleccion.motor;
                if (ERRORES_DE_CUENTA.has(tipo)) {
                    reComprobar = true;
                    if (MOTORES.includes(m) && ESTADOS.includes(tipo))
                        estados = { ...estados, [m]: { estado: tipo } };
                }
                log('aviso', `mensaje ${id}: ${m} ${eleccion.modelo} error ${tipo} en ${ahora() - t0} ms`);
                return { parcial: { t: 'error', tipo, texto: textoDe(tipo, r?.detalle, idioma, m), motor: m } };
            }
            if (herramientas === true) {
                aviso = avisoPorMotor[r.motor] ?? null;
                aviso = avisoHerramientas(r, tieneHerramientas(r.motor) ? conHerramientas : null, texto) ?? aviso;
            }
            if (aviso)
                log('aviso', `mensaje ${id}: herramientas ${aviso}`);
            const { parcial, historia, quitados } = await armar({
                b, pj, id, texto, idioma, datosTurno, pjRuta, textoIA: r.texto, leidas: r.paginas ?? null, nombreMotor: r.motor, aviso,
            });
            log('info', `mensaje ${id}: ${r.motor} ${eleccion.modelo} contestó en ${ahora() - t0} ms (${quitados.length} quitados)`);
            return { parcial, historia };
        }
        catch (e) {
            log('error', `mensaje ${id}: fallo interno en el turno (${e?.code || e?.name || 'Error'})`);
            return { parcial: { t: 'error', tipo: 'fallo', texto: textoDe('fallo', 'interno', idioma) } };
        }
    }
    // ---------- recibir ----------
    function admitir(completo) {
        const { pj, id } = completo;
        const clave = `${pj}|${id}`;
        if (vistos.has(clave) || guardado.recibidos[pj] === id)
            return Promise.resolve(null);
        vistos.set(clave, true);
        while (vistos.size > MAX_VISTOS)
            vistos.delete(vistos.keys().next().value);
        rUltima = acotarRanura(completo.r);
        const toques = [];
        const n = numeroDe(id);
        if (n !== null)
            toques.push(tocar(n % 2 === 0 ? 'recibido_par' : 'recibido_impar'));
        apuntarRecibido(guardado.recibidos, pj, id);
        const mensaje = completo.mensaje && typeof completo.mensaje === 'object' ? completo.mensaje : {};
        const idioma = mensaje.idioma === 'en' ? 'en' : 'es';
        const peticion = { pj, id, c: completo.c, idioma, mensaje };
        log('info', `mensaje ${id} recibido`);
        // Un JSON ilegible no se contesta y no toca el historial: no se sabe si llevaba «nueva» (Ruling F4-35).
        if (completo.error) {
            return terminar(peticion, { t: 'error', tipo: 'fallo', texto: textoDe('fallo', 'mensaje_ilegible', idioma) }, toques);
        }
        // Uno que no cabe en la cola no se contesta, pero el addon ya gastó su «nueva»: se apunta igual.
        if (pendientes >= MAX_COLA) {
            log('aviso', `mensaje ${id}: cola llena (ocupado)`);
            if (mensaje.nueva === true)
                guiasRecientes.delete(pj);
            const nueva = mensaje.nueva === true ? anadirHistorial(pj, 'nueva', '') : Promise.resolve();
            const hecho = terminar(peticion, { t: 'error', tipo: 'ocupado', texto: textoErrorMotor('ocupado', '', idioma) }, toques);
            return Promise.all([hecho, nueva]).then(([registro]) => registro);
        }
        pendientes++;
        avisar();
        const paso = cadenaTurnos.then(async () => {
            const { parcial, historia } = await turno(peticion);
            const hecho = registrar(peticion, parcial);
            await hecho.publicado;
            if (historia)
                for (const [t, x] of historia)
                    await anadirHistorial(pj, t, x);
            return hecho;
        });
        // La cola sigue en cuanto el buzón está escrito: los pulsos de los timbres no la paran.
        cadenaTurnos = paso.then(() => { }, () => { }).finally(() => {
            pendientes--;
            avisar();
        });
        return paso.then((hecho) => rematar(hecho, toques)).catch(() => null);
    }
    function recibirTrama(bytes) {
        try {
            const completo = reunidor.anadir(leerTrama(bytes));
            if (!completo)
                return Promise.resolve(null);
            return admitir(completo);
        }
        catch (e) {
            log('error', `trama: fallo interno (${e?.code || e?.name || 'Error'})`);
            return Promise.resolve(null);
        }
    }
    async function publicarEstado(nuevos) {
        if (nuevos && typeof nuevos === 'object') {
            const de = (m) => {
                const v = nuevos[m];
                if (typeof v === 'string')
                    return { estado: v };
                if (v && typeof v === 'object')
                    return v;
                return estados?.[m] ?? { estado: 'sin_instalar' };
            };
            estados = Object.fromEntries(MOTORES.map((m) => [m, de(m)]));
            estadosCuando = ahora();
            reComprobar = false;
        }
        else {
            await estadosMotores();
        }
        avisar();
        try {
            const r = await publicar({ conTimbre: rUltima !== null, primeras: true });
            await r.toque;
            return { escritas: r.escritas, fallos: r.fallos };
        }
        catch {
            return { escritas: [], fallos: [] };
        }
    }
    async function inactivo() {
        for (;;) {
            const turnos = cadenaTurnos;
            const pub = cadenaPublicar;
            const pen = cadenaPendientes;
            await turnos;
            await pub;
            await pen;
            if (turnos === cadenaTurnos && pub === cadenaPublicar && pen === cadenaPendientes)
                return;
        }
    }
    return { recibirTrama, publicarEstado, estado, alCambiar, inactivo, recargarBase, baseActual: () => baseLista };
}
