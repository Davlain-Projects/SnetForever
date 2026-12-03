// Instrucciones del sistema y entrada de cada turno para la IA (no dependen del motor).
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
// Las instrucciones: texto fijo, el mismo para cualquier motor.
export const SISTEMA = readFileSync(new URL('./prompt/sistema.md', import.meta.url), 'utf8');
// Secciones de sistema.md por tema (usadas por la herramienta `instrucciones` del catálogo de herramientas).
const TEXTO = SISTEMA.replace(/\r\n/g, '\n');
const PARTES = TEXTO.split(/^(?=## )/m);
const tituloDe = (seccion) => seccion.split('\n')[0].replace(/^## /, '').replace(/ \(.*$/, '').trim();
const SECCIONES = new Map(PARTES.slice(1).map((s) => [tituloDe(s), s.trimEnd()]));
export const TEMAS = Object.freeze([
    { tema: 'pines_rutas', titulo: 'Pines y rutas',
        cuando: 'antes de poner en el bloque `snet` una `ruta`, `pines`, `pinesWeb`, `rutaZona`, `abrirGuia` o `guiaNueva`, y para un plan de subida, un speed run o una ruta de entregas' },
    { tema: 'inventario', titulo: 'Inventario',
        cuando: 'antes de aconsejar qué vender, guardar, usar o equipar, o de poner `marcas`' },
    { tema: 'talentos', titulo: 'Talentos, profesiones y subasta',
        cuando: 'antes de hablar de sus talentos, de sus profesiones o de los precios de la subasta' },
    { tema: 'comercio', titulo: 'Comercio',
        cuando: 'antes de hablar de `datos.comercio` o de proponer un grupo o una regla de compra (`comercio`)' },
    { tema: 'misiones_fuera', titulo: 'Misiones que no están en la base',
        cuando: 'cuando una misión no está en la base o viene `datos.misionApi`' },
].map((t) => Object.freeze(t)));
const normal = (v) => String(v).trim().replace(/\s+/g, ' ').toLowerCase();
/** El tema de TEMAS por su clave o su título (sin mirar mayúsculas ni espacios de más) | null. */
export function buscarTema(tema) {
    if (typeof tema !== 'string' || tema.trim() === '')
        return null;
    const t = normal(tema);
    return TEMAS.find((x) => x.tema === t || normal(x.titulo) === t) ?? null;
}
export function textoDeTema(tema) {
    const hallado = buscarTema(tema);
    return hallado ? SECCIONES.get(hallado.titulo) ?? null : null;
}
// Nada de lo que viene del juego o del jugador puede cerrar el bloque de datos antes de tiempo.
export const neutralizar = (texto) => String(texto).replace(/<\/datos_juego/gi, '<\\/datos_juego');
/** Bloque de datos del juego con un id nuevo: `<datos_juego id="…">`, los datos en JSON y su cierre (3 líneas). */
export function bloqueDatos(datos) {
    const id = randomBytes(4).toString('hex');
    return [`<datos_juego id="${id}">`, neutralizar(JSON.stringify(datos ?? {})), `</datos_juego id="${id}">`].join('\n');
}
const ROLES_IA = new Set(['ia', 'assistant']);
// Prueba B (15-nov, en el juego con haiku): con las herramientas conectadas la IA contestaba sin llamar a ninguna. Con
// ellas, justo antes de la pregunta va esta línea fija de la app (sistema.md la explica en «Cómo viene el mensaje»).
export const LINEA_HERRAMIENTAS = 'Herramientas de SnetForever disponibles: úsalas antes de responder '
    + '(guía, ruta o «qué hago aquí»: primero buscar_guias; un sitio: pnj, mision o como_llegar).';
// historial: [{rol: 'jugador'|'ia', texto}] en orden; texto: la pregunta nueva del jugador.
// herramientas: true solo cuando la pregunta va con el servidor de guías (Claude/Codex); sin ellas, nada.
export function construirEntrada({ datos, historial = [], texto = '', herramientas = false }) {
    const partes = [bloqueDatos(datos), ''];
    for (const h of historial) {
        if (!h || typeof h.texto !== 'string')
            continue;
        partes.push(`${ROLES_IA.has(h.rol) ? 'IA' : 'Jugador'}: ${neutralizar(h.texto)}`);
    }
    if (historial.length > 0)
        partes.push('');
    if (herramientas === true)
        partes.push(LINEA_HERRAMIENTAS);
    partes.push('Pregunta del jugador:', neutralizar(texto));
    return partes.join('\n');
}
