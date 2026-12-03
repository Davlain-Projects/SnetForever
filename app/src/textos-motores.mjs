// Textos bilingües (es/en) de los motores de IA (AGY, T3 Code, Claude Code y ChatGPT/Codex): nombres visibles,
// descripciones de estado, mensajes de error para AGY y T3 Code, y guía de configuración de los 4 motores.
import { textoError, textoDetalle } from './textos.mjs';
export const NOMBRES_MOTOR = Object.freeze({
    agy: 'AGY (Antigravity)',
    t3: 'T3 Code',
    claude: 'Claude Code',
    codex: 'ChatGPT (Codex)',
});
export const ESTADOS_MOTOR = Object.freeze({
    es: Object.freeze({
        ok: 'listo',
        sin_instalar: 'no instalado',
        sin_sesion: 'sin sesión',
        sin_vincular: 'sin vincular',
        servidor_cerrado: 'servidor cerrado',
        pago_por_uso: 'pago por uso',
        desconocido: 'no se pudo comprobar',
    }),
    en: Object.freeze({
        ok: 'ready',
        sin_instalar: 'not installed',
        sin_sesion: 'not signed in',
        sin_vincular: 'not linked',
        servidor_cerrado: 'server stopped',
        pago_por_uso: 'pay-as-you-go',
        desconocido: 'could not be checked',
    }),
});
export const ERRORES_AGY = Object.freeze({
    es: Object.freeze({
        sin_instalar: 'AGY (Antigravity) no está instalado en este PC. Instálalo, inicia sesión en Antigravity y vuelve a comprobar los motores en SnetForever.',
        sin_sesion: 'AGY (Antigravity) no tiene la sesión iniciada. Inicia sesión en Antigravity y después pulsa «Comprobar motores» en SnetForever.',
        limite: 'Has llegado al límite de uso de tu cuenta de AGY (Antigravity). Prueba más tarde o elige otro motor.',
        desconocido: 'No se pudo comprobar AGY (Antigravity) (%s). Pulsa «Comprobar motores» en SnetForever.',
    }),
    en: Object.freeze({
        sin_instalar: 'AGY (Antigravity) is not installed on this PC. Install it, sign in to Antigravity, and check engines again in SnetForever.',
        sin_sesion: 'AGY (Antigravity) is not signed in. Sign in to Antigravity and then click "Check engines" in SnetForever.',
        limite: 'You have reached the usage limit of your AGY (Antigravity) account. Try again later or choose another engine.',
        desconocido: 'Could not check AGY (Antigravity) (%s). Click "Check engines" in SnetForever.',
    }),
});
export const ERRORES_T3 = Object.freeze({
    es: Object.freeze({
        sin_instalar: 'T3 Code no está instalado en este PC. Instálalo o indica la ruta de t3 en los ajustes de motores de SnetForever.',
        sin_sesion: 'El servidor de T3 Code no está abierto o no tiene sesión lista. Abre la app T3 Code y pulsa «Comprobar motores» en SnetForever.',
        servidor_cerrado: 'El servidor de T3 Code no está abierto. Abre la aplicación T3 Code en tu PC y vuelve a intentarlo.',
        sin_vincular: 'El proyecto de SnetForever aún no está vinculado en T3 Code. Abre los ajustes de SnetForever y pulsa «Vincular T3 Code».',
        limite: 'Has llegado al límite de uso del proveedor conectado en T3 Code. Prueba más tarde o elige otro motor.',
        desconocido: 'No se pudo comprobar T3 Code (%s). Abre T3 Code y pulsa «Comprobar motores» en SnetForever.',
    }),
    en: Object.freeze({
        sin_instalar: 'T3 Code is not installed on this PC. Install it or set the t3 path in SnetForever engine settings.',
        sin_sesion: 'The T3 Code server is not running or not ready. Open the T3 Code app and click "Check engines" in SnetForever.',
        servidor_cerrado: 'The T3 Code server is not running. Open the T3 Code app on your PC and try again.',
        sin_vincular: 'The SnetForever workspace is not linked in T3 Code yet. Open SnetForever settings and click "Link T3 Code".',
        limite: 'You have reached the usage limit of the provider connected in T3 Code. Try again later or choose another engine.',
        desconocido: 'Could not check T3 Code (%s). Open T3 Code and click "Check engines" in SnetForever.',
    }),
});
export const GUIA_IA_MOTORES = Object.freeze({
    es: Object.freeze([
        'Para usar el chat con la IA hace falta al menos uno de estos motores en tu PC: AGY (Antigravity), T3 Code, Claude Code o ChatGPT (Codex). SnetForever nunca te pedirá contraseñas ni claves.',
        'AGY (Antigravity): instala agy e inicia sesión con tu cuenta de Google Antigravity.',
        'T3 Code: abre T3 Code y pulsa «Vincular T3 Code» desde los ajustes de SnetForever.',
        'Claude Code: instálalo desde claude.com/claude-code y ejecuta claude y /login con tu suscripción Pro o Max.',
        'Codex: instálalo con npm install -g @openai/codex y ejecuta codex login con tu cuenta de ChatGPT.',
        'Cuando termines, pulsa «Volver a comprobar». Puedes seguir sin esto: la guía de leveo funciona igual y el chat se activará cuando conectes un motor.',
    ]),
    en: Object.freeze([
        'To use the AI chat you need at least one of these engines on your PC: AGY (Antigravity), T3 Code, Claude Code, or ChatGPT (Codex). SnetForever will never ask you for passwords or keys.',
        'AGY (Antigravity): install agy and sign in with your Google Antigravity account.',
        'T3 Code: open T3 Code and click "Link T3 Code" in SnetForever settings.',
        'Claude Code: install it from claude.com/claude-code and run claude then /login with your Pro or Max subscription.',
        'Codex: install it with npm install -g @openai/codex and run codex login with your ChatGPT account.',
        'When you are done, press "Check again". You can continue without this: the levelling guide works the same and chat will turn on once an engine is connected.',
    ]),
});
const DETALLES_MOTORES = {
    es: {
        agy_no_esta: 'AGY no está en este PC',
        t3_no_esta: 'T3 Code no está en este PC',
        t3_servidor_cerrado: 'el servidor de T3 Code no está abierto',
        t3_sin_vincular: 'el proyecto no está vinculado en T3 Code',
        ruta_agy: 'la ruta de AGY o de los datos tiene caracteres no admitidos (& ! % ^ …)',
        ruta_t3: 'la ruta de T3 Code o de los datos tiene caracteres no admitidos (& ! % ^ …)',
    },
    en: {
        agy_no_esta: 'AGY is not on this PC',
        t3_no_esta: 'T3 Code is not on this PC',
        t3_servidor_cerrado: 'the T3 Code server is not running',
        t3_sin_vincular: 'the workspace is not linked in T3 Code',
        ruta_agy: 'the path of AGY or the data folder has characters that are not allowed (& ! % ^ …)',
        ruta_t3: 'the path of T3 Code or the data folder has characters that are not allowed (& ! % ^ …)',
    },
};
const RECONOCER_MOTORES = [
    [/^agy no está en este PC$/i, 'agy_no_esta'],
    [/^t3 no está en este PC$/i, 't3_no_esta'],
    [/^el servidor de T3 Code no está abierto$/i, 't3_servidor_cerrado'],
    [/^el proyecto no está vinculado en T3 Code$/i, 't3_sin_vincular'],
    [/^la ruta de AGY o de los datos tiene caracteres no admitidos/i, 'ruta_agy'],
    [/^la ruta de T3 Code o de los datos tiene caracteres no admitidos/i, 'ruta_t3'],
];
/** Resumen limpio cuando un motor está listo (`ok`), sin listas truncadas ni dobles paréntesis `))`. */
export function textoPistaMotorOk(nModelos = 0, idioma = 'es') {
    const lang = idioma === 'en' ? 'en' : 'es';
    const n = Number.isInteger(nModelos) && nModelos > 0 ? nModelos : 0;
    if (n === 0) {
        return lang === 'en' ? 'Ready to reply in game.' : 'Listo para responder en el juego.';
    }
    if (lang === 'en') {
        return n === 1
            ? 'Ready to reply in game · 1 model available'
            : `Ready to reply in game · ${n} models available`;
    }
    return n === 1
        ? 'Listo para responder en el juego · 1 modelo disponible'
        : `Listo para responder en el juego · ${n} modelos disponibles`;
}
/**
 * Traduce un detalle de error de cualquiera de los 4 motores al idioma pedido.
 * Si recibe un objeto de estado de motor (`{ estado: 'ok', catalogoModelos?, modelos?, totalModelos? }`)
 * o `'ok'`, devuelve un resumen limpio sin listas truncadas ni dobles paréntesis `))`.
 */
export function textoDetalleMotor(detalle, idioma = 'es') {
    if (detalle && typeof detalle === 'object') {
        const estado = detalle.estado === 'sin_sesion' && detalle.servidorCerrado
            ? 'servidor_cerrado'
            : detalle.estado;
        if (estado === 'ok') {
            const n = Array.isArray(detalle.catalogoModelos)
                ? detalle.catalogoModelos.length
                : Array.isArray(detalle.modelos)
                    ? detalle.modelos.length
                    : (Number.isInteger(detalle.totalModelos) ? detalle.totalModelos : 0);
            return textoPistaMotorOk(n, idioma);
        }
        if (typeof detalle.motivo === 'string' && detalle.motivo.trim()) {
            return textoDetalleMotor(detalle.motivo, idioma);
        }
        return textoEstadoMotor(estado, idioma);
    }
    const d = typeof detalle === 'string' ? detalle.trim() : '';
    if (d === 'ok')
        return textoPistaMotorOk(0, idioma);
    const tabla = DETALLES_MOTORES[idioma === 'en' ? 'en' : 'es'];
    if (Object.hasOwn(DETALLES_MOTORES.es, d))
        return tabla[d];
    for (const [patron, codigo] of RECONOCER_MOTORES) {
        if (patron.test(d))
            return tabla[codigo];
    }
    return textoDetalle(detalle, idioma);
}
/** Etiqueta de estado de un motor en es/en. */
export function textoEstadoMotor(estado, idioma = 'es') {
    const tabla = ESTADOS_MOTOR[idioma === 'en' ? 'en' : 'es'];
    return Object.hasOwn(tabla, estado) ? tabla[estado] : tabla.desconocido;
}
/** Línea corta de motor listo: «Motor: AGY (Antigravity)» / «Engine: T3 Code» / «Motor: Claude» / «Motor: ChatGPT (Codex)». */
export function textoMotorActivo(motor, idioma = 'es') {
    const prefijo = idioma === 'en' ? 'Engine' : 'Motor';
    if (motor === 'claude')
        return `${prefijo}: Claude`;
    const nombre = Object.hasOwn(NOMBRES_MOTOR, motor) ? NOMBRES_MOTOR[motor] : NOMBRES_MOTOR.claude;
    return `${prefijo}: ${nombre}`;
}
/** Mensaje de error P6 para cualquiera de los 4 motores (AGY, T3 Code, Claude Code o Codex). */
export function textoErrorMotor(tipo, detalle = '', idioma = 'es', motor = 'claude') {
    const lang = idioma === 'en' ? 'en' : 'es';
    const propias = motor === 'agy' ? ERRORES_AGY[lang] : motor === 't3' ? ERRORES_T3[lang] : null;
    if (propias && Object.hasOwn(propias, tipo)) {
        return propias[tipo].replace('%s', () => String(detalle || '?'));
    }
    if (tipo === 'sin_motor') {
        return lang === 'en'
            ? 'No AI engine is ready (AGY, T3 Code, Claude Code, or ChatGPT/Codex). Open the SnetForever settings to check each engine.'
            : 'No hay ningún motor de IA listo (AGY, T3 Code, Claude Code ni ChatGPT/Codex). Abre los ajustes de SnetForever para ver el estado de cada uno.';
    }
    return textoError(tipo, detalle, lang, motor);
}
/** Resumen de los 4 motores cuando ninguno está listo. */
export function textoSinMotorTodos(estados, idioma = 'es', orden = ['agy', 't3', 'claude', 'codex']) {
    const lang = idioma === 'en' ? 'en' : 'es';
    const cabeza = lang === 'en' ? 'No engine is ready' : 'No hay ningún motor listo';
    const partes = orden.map((m) => {
        const e = estados && typeof estados === 'object' && Object.hasOwn(estados, m) ? estados[m] : undefined;
        const s = e && typeof e === 'object' ? e.estado : undefined;
        return `${NOMBRES_MOTOR[m] || m} (${textoEstadoMotor(s, lang)})`;
    });
    return `${cabeza}: ${partes.join(', ')}.`;
}
