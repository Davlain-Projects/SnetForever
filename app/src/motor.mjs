// Elige entre AGY, T3 Code, Claude Code y Codex y les pasa la pregunta. Sin claves, sin red propia y sin
// borrar nada: solo decide y delega en agy.mjs, t3.mjs, claude.mjs o codex.mjs.
//
// REGLA DE SEGURIDAD: jamás se elige un motor cuyo estado de `comprobar()` no sea exactamente 'ok'. pago_por_uso,
// desconocido, sin_sesion, sin_vincular, servidor_cerrado y sin_instalar (y cualquier otro valor) nunca preguntan.
//
// `config.motor`: 'auto' (por defecto, también si falta o no es válido: lo no válido se avisa una vez en el registro),
//   'agy', 't3', 'claude' o 'codex'.
//   auto    -> orden agy -> t3 -> claude -> codex (o `config.ordenMotores` si se indica); con respaldo automático al
//              siguiente motor en 'ok' si el elegido falla por `limite` o `sin_sesion`.
//   forzado -> solo si ese motor está ok; si no, {error: <su estado>, motor}. Nunca se pasa a otro sin decirlo.
//
// FORMA DE RESULTADO de `preguntar`:
//   { ok: true, texto, ms, motor } | { ok: false, tipo, detalle, motor }   (motor es null si no hay ninguno elegido)
import { preguntar as preguntarAgy, resolverAgy } from './agy.mjs';
import { preguntar as preguntarT3, resolverT3 } from './t3.mjs';
import { preguntar as preguntarClaude, resolverClaude } from './claude.mjs';
import { preguntar as preguntarCodex, resolverCodex } from './codex.mjs';
import { textoMotorActivo, textoSinMotorTodos, textoErrorMotor } from './textos-motores.mjs';
import { log } from './registro.mjs';
export const MOTORES = ['agy', 't3', 'claude', 'codex'];
export const VALORES_MOTOR = ['auto', ...MOTORES];
const ESTADOS = ['ok', 'sin_instalar', 'sin_sesion', 'sin_vincular', 'servidor_cerrado', 'pago_por_uso', 'desconocido'];
const TIPOS_RESPALDO = new Set(['limite', 'sin_sesion']);
/** Estado de un motor tal como lo dio comprobar(): un texto conocido, o 'desconocido' si falta o no se entiende. */
function estadoDe(estados, motor) {
    // Solo propiedades propias: un estado heredado por prototipo no cuenta.
    const e = estados && typeof estados === 'object' && Object.hasOwn(estados, motor) ? estados[motor] : undefined;
    const s = e && typeof e === 'object' && Object.hasOwn(e, 'estado') ? e.estado : undefined;
    return ESTADOS.includes(s) ? s : 'desconocido';
}
function motivoDe(estados, motor) {
    const e = estados && typeof estados === 'object' ? estados[motor] : undefined;
    return e && typeof e === 'object' && typeof e.motivo === 'string' ? e.motivo : '';
}
/** Orden de prioridad en modo auto: `config.ordenMotores` (filtrado a MOTORES válidos sin duplicados) + el resto. */
export function ordenMotoresDe(config) {
    const pedido = Array.isArray(config?.ordenMotores) ? config.ordenMotores : [];
    const salida = [];
    for (const m of pedido) {
        if (MOTORES.includes(m) && !salida.includes(m))
            salida.push(m);
    }
    for (const m of MOTORES) {
        if (!salida.includes(m))
            salida.push(m);
    }
    return salida;
}
// Valores no válidos de config.motor ya avisados en el registro (cada uno una sola vez por ejecución).
const motoresAvisados = new Set();
const MAX_AVISADOS = 20;
function motorConfigurado(config) {
    const m = config && typeof config === 'object' ? config.motor : undefined;
    if (typeof m === 'string' && VALORES_MOTOR.includes(m))
        return m;
    if (m !== undefined && m !== null)
        avisarMotorRaro(m);
    return 'auto';
}
function avisarMotorRaro(m) {
    const valor = typeof m === 'string' ? JSON.stringify(m.length > 20 ? `${m.slice(0, 20)}…` : m) : typeof m;
    if (motoresAvisados.has(valor) || motoresAvisados.size >= MAX_AVISADOS)
        return;
    motoresAvisados.add(valor);
    log('aviso', `config.motor no válido (${valor}): se usa «auto» (los válidos son ${VALORES_MOTOR.join(', ')})`);
}
const SLUG_MODELO = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const SLUG_MODELO_DIRECTO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/**
 * Traduce el modelo elegido en el juego al identificador que entiende cada motor.
 * - AGY y T3 Code: aceptan niveles clásicos, `auto`/`defecto` y slugs concretos (incluyendo `proveedor/modelo`).
 * - Claude Code: acepta `haiku`/`sonnet`/`opus`/`fable`/`auto`/`defecto` y slugs directos (p. ej. `claude-opus-5-5`).
 * - Codex: traduce `haiku` -> `rapido` y `sonnet`/`opus`/`fable` -> `listo`; deja pasar `auto`/`defecto`, `rapido`/`listo`
 *   y slugs directos (p. ej. `gpt-6.2-sol`). Lo raro -> el seguro y barato.
 */
export function traducirModelo(motor, iaModelo) {
    const crudo = typeof iaModelo === 'string' ? iaModelo.trim() : '';
    if (motor === 'agy' || motor === 't3') {
        if (crudo && SLUG_MODELO.test(crudo))
            return crudo;
        return 'haiku';
    }
    if (motor === 'codex') {
        if (crudo === 'haiku')
            return 'rapido';
        if (crudo === 'sonnet' || crudo === 'opus' || crudo === 'fable')
            return 'listo';
        if (crudo && SLUG_MODELO_DIRECTO.test(crudo))
            return crudo;
        return 'rapido';
    }
    if (crudo && SLUG_MODELO_DIRECTO.test(crudo))
        return crudo;
    return 'haiku';
}
/**
 * {motor, modelo, esfuerzo} | {error: 'sin_motor', estados} | {error: <estado>, motor}. `esfuerzo` es siempre null:
 * cada motor decide su propio esfuerzo. `iaModelo` es opcional (por defecto el rápido).
 */
export function elegirMotor(config, estados, iaModelo) {
    const quiere = motorConfigurado(config);
    if (quiere !== 'auto') {
        const s = estadoDe(estados, quiere);
        if (s !== 'ok')
            return { error: s, motor: quiere };
        return { motor: quiere, modelo: traducirModelo(quiere, iaModelo), esfuerzo: null };
    }
    for (const m of ordenMotoresDe(config)) {
        if (estadoDe(estados, m) === 'ok')
            return { motor: m, modelo: traducirModelo(m, iaModelo), esfuerzo: null };
    }
    return { error: 'sin_motor', estados };
}
/**
 * Pone un espacio delante de toda línea que empiece por «ERROR:». Codex repite la entrada por stderr y clasifica sus
 * errores por esas líneas: así no toma como suyo lo que escribió el jugador (tarea 15b). Solo se usa con Codex.
 */
export function neutralizarError(texto) {
    return String(texto ?? '').replace(/^ERROR:/gm, ' ERROR:');
}
function resolverPara(motor, config, env, programas) {
    if (programas && Object.hasOwn(programas, motor))
        return programas[motor];
    if (motor === 'agy')
        return resolverAgy({ config, env });
    if (motor === 't3')
        return resolverT3({ config, env });
    if (motor === 'codex')
        return resolverCodex({ env });
    return resolverClaude({ env });
}
/**
 * Elige el motor, traduce el modelo y pregunta. En modo `auto`, si el motor elegido falla por `limite` o `sin_sesion`,
 * intenta automáticamente los demás motores en estado `'ok'` siguiendo el orden de prioridad.
 * Sin motor devuelve {ok: false, tipo: <estado o 'sin_motor'>, detalle, motor} sin lanzar nada.
 */
export async function preguntar({ config, estados, iaModelo, sistema, entrada, entradaDeMotor, nueva, pj, trabajo, env, tiempoMax, programas, modulos, herramientas, } = {}) {
    const quiere = motorConfigurado(config);
    const e = elegirMotor(config, estados, iaModelo);
    if (e.error) {
        const detalle = e.motor ? motivoDe(estados, e.motor) || e.error : 'ningún motor listo';
        return { ok: false, tipo: e.error, detalle: String(detalle), motor: e.motor || null };
    }
    const candidatos = quiere === 'auto'
        ? ordenMotoresDe(config).filter((m) => estadoDe(estados, m) === 'ok')
        : [e.motor];
    const reales = {
        agy: { preguntar: preguntarAgy },
        t3: { preguntar: preguntarT3 },
        claude: { preguntar: preguntarClaude },
        codex: { preguntar: preguntarCodex },
    };
    const m = modulos ? { ...reales, ...modulos } : reales;
    let ultimo = null;
    for (let i = 0; i < candidatos.length; i++) {
        const motor = candidatos[i];
        const modelo = traducirModelo(motor, iaModelo);
        const c = resolverPara(motor, config, env, programas);
        const entradaMotor = typeof entradaDeMotor === 'function' ? entradaDeMotor(motor) : entrada;
        let r;
        if (motor === 'agy') {
            r = await m.agy.preguntar({
                programa: c,
                iaModelo: modelo,
                sistema,
                entrada: entradaMotor,
                nueva,
                pj,
                trabajo,
                env,
                herramientas,
                configAgy: config?.agy,
                tiempoMax,
            });
        }
        else if (motor === 't3') {
            r = await m.t3.preguntar({
                programa: c,
                iaModelo: modelo,
                sistema,
                entrada: entradaMotor,
                nueva,
                pj,
                trabajo,
                env,
                configT3: config?.t3,
                tiempoMax,
            });
        }
        else {
            const opciones = { modelo, sistema, entrada: entradaMotor, tiempoMax };
            if (motor === 'codex') {
                opciones.sistema = neutralizarError(sistema);
                opciones.entrada = neutralizarError(entradaMotor);
                opciones.config = config;
                const mcp = herramientas?.codex?.mcp ?? herramientas?.mcp;
                if (mcp)
                    opciones.mcp = mcp;
            }
            else {
                opciones.configClaude = config?.claude;
                const hClaude = herramientas?.claude
                    ?? (typeof herramientas?.mcpConfig === 'string'
                        ? { mcpConfig: herramientas.mcpConfig, ...(herramientas.nombres !== undefined ? { nombres: herramientas.nombres } : {}) }
                        : (herramientas && !('mcp' in herramientas) && !('codex' in herramientas) ? herramientas : null));
                if (hClaude)
                    opciones.herramientas = hClaude;
            }
            r = await m[motor].preguntar(c, opciones);
        }
        const resultado = { ...r, motor };
        if (resultado.ok)
            return resultado;
        ultimo = resultado;
        if (quiere === 'auto' && TIPOS_RESPALDO.has(resultado.tipo) && i + 1 < candidatos.length) {
            log('aviso', `motor ${motor} falló con ${resultado.tipo}: se intenta el siguiente motor listo`);
            continue;
        }
        return resultado;
    }
    return ultimo || { ok: false, tipo: 'sin_motor', detalle: 'ningún motor listo', motor: null };
}
/**
 * Para la bandeja y el buzón: {motor: 'agy' | 't3' | 'claude' | 'codex' | null, estado, texto}.
 * `motor` es el que se usaría; `estado` es 'ok', el estado del motor forzado, o 'sin_motor'.
 */
export function estadoMotor(config, estados, idioma = 'es') {
    const e = elegirMotor(config, estados);
    if (!e.error)
        return { motor: e.motor, estado: 'ok', texto: textoMotorActivo(e.motor, idioma) };
    if (e.motor) {
        const motivo = motivoDe(estados, e.motor);
        return { motor: null, estado: e.error, texto: textoErrorMotor(e.error, motivo, idioma, e.motor) };
    }
    return { motor: null, estado: 'sin_motor', texto: textoSinMotorTodos(estados, idioma, ordenMotoresDe(config)) };
}
