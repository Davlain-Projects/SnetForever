// Bandeja del sistema y ventana de ajustes (tarea 20): lanza el ayudante de PowerShell (ayudantes/bandeja.ps1,
// que carga ayudantes/ventana.ps1 en el mismo hilo STA de WinForms), y habla con él por líneas JSON.
// Si el ayudante muere solo, se vuelve a lanzar y se le repite lo último que se le dijo. Aquí no se escribe ningún archivo.
//
// lanzarBandeja({script?, alMenu?, textos?, lanzar?, powershell?, esperas?, esperaSalida?})
// (tras 5 fallos seguidos, un intento por minuto: `esperaLarga`)
//   -> {estado(texto, icono = 'ok', {lineas = [], tooltip}), globo(titulo, texto), motor(valor),
//       entradas({actualizacion, avisos, version}), inicio(activo), textos(menu), ui(datos),
//       actualizar(datos), abrirVentana(), parar() -> Promise}
//   alMenu(accion, valor):
//     - Menú de la bandeja: 'abrir_ventana' | 'comprobar' | 'registro' | 'carpeta' | 'salir'
//       | 'motor' (con valor 'auto' | 'agy' | 't3' | 'claude' | 'codex')
//       | 'actualizar' | 'avisos' | 'avisos_archivo' | 'avisos_copiar' | 'inicio'
//       | 'guias' | 'enlace' | 'enlaces'
//     - Ventana de ajustes: 'cambiar_idioma' | 'elegir_motor' | 'probar_ia_ventana' | 'vincular_t3'
//       | 'guardar_config_motores' | 'cambiar_inicio' | 'cambiar_auto_actualizar'
//       | 'abrir_datos' | 'abrir_guias' | 'abrir_registro' | 'buscar_actualizaciones'
//   textos(menu): actualiza en vivo los textos del menú de la bandeja (y los recuerda al relanzar)
//   ui(datos) / actualizar(datos): envía el estado completo y textos localizados a la ventana de ajustes
//   abrirVentana(): abre y enfoca la ventana de ajustes
//   parar(): le manda `salir` (quita el icono y cierra la ventana), espera a que termine y, si no sale en
//            `esperaSalida` ms, lo mata por su PID (nunca por nombre)
// abrirRuta(ruta): abre una carpeta (o enseña un archivo) con el Explorador de Windows.
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POWERSHELL } from './captura.mjs';
import { log } from './registro.mjs';
export const SCRIPT_BANDEJA = join(dirname(fileURLToPath(import.meta.url)), '..', 'ayudantes', 'bandeja.ps1');
export const SCRIPT_VENTANA = join(dirname(fileURLToPath(import.meta.url)), '..', 'ayudantes', 'ventana.ps1');
export const TOOLTIP_MAX = 63; // el límite de Windows para el texto del icono
export const ESPERAS_RELANZAR = [2000, 5000, 10_000];
export const FALLOS_MAX = 5; // relanzamientos fallidos seguidos antes de pasar a la espera larga
export const ESPERA_LARGA = 60_000; // como la captura: tras FALLOS_MAX fallos seguidos, un intento por minuto
export const VIDA_ESTABLE = 60_000; // si vivió tanto, la cuenta de fallos vuelve a empezar
export const ESPERA_SALIDA = 1500;
const LINEA_MAX = 64 * 1024;
const ACCIONES = new Set([
    'abrir_ventana', 'comprobar', 'registro', 'carpeta', 'salir', 'motor',
    'actualizar', 'avisos', 'avisos_archivo', 'avisos_copiar', 'inicio',
    'guias', 'enlace', 'enlaces',
    'cambiar_idioma', 'elegir_motor', 'probar_ia_ventana', 'vincular_t3',
    'guardar_config_motores', 'cambiar_inicio', 'cambiar_auto_actualizar',
    'abrir_datos', 'abrir_guias', 'abrir_registro', 'buscar_actualizaciones',
]);
const ACCIONES_OBJETO = new Set(['vincular_t3', 'guardar_config_motores']);
/** El texto en una sola línea y de como mucho `max` caracteres (con «…» al final si se recorta). */
export function recortar(texto, max) {
    const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
    return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}
export function lanzarBandeja({ script = SCRIPT_BANDEJA, alMenu = (() => { }), textos = {}, lanzar = spawn, powershell = POWERSHELL, esperas = ESPERAS_RELANZAR, esperaLarga = ESPERA_LARGA, esperaSalida = ESPERA_SALIDA, } = {}) {
    let hijo = null;
    let parado = false;
    let temporizador = null;
    let fallos = 0;
    let finParar = null;
    let ultimoEstado = null;
    let ultimoMotor = null;
    let ultimasEntradas = null;
    let ultimoInicio = null;
    let ultimoUi = null;
    let textosActuales = textos;
    function enviar(mensaje) {
        if (!hijo)
            return;
        try {
            hijo.stdin.write(`${JSON.stringify(mensaje)}\n`);
        }
        catch {
            // el ayudante ya no escucha
        }
    }
    function linea(texto) {
        let m;
        try {
            m = JSON.parse(texto);
        }
        catch {
            return;
        }
        if (!m || (m.t !== 'menu' && m.t !== 'ui') || !ACCIONES.has(m.accion))
            return;
        let valor;
        if (typeof m.valor === 'string' || typeof m.valor === 'boolean') {
            valor = m.valor;
        }
        else if (ACCIONES_OBJETO.has(m.accion)) {
            valor = m;
        }
        try {
            alMenu(m.accion, valor);
        }
        catch (e) {
            log('error', `bandeja: fallo al atender «${m.accion}» (${e?.code || e?.name || 'Error'})`);
        }
    }
    function programar() {
        if (parado)
            return;
        if (fallos === FALLOS_MAX)
            log('error', 'bandeja: el ayudante no se mantiene vivo; se prueba una vez por minuto');
        const ms = fallos >= FALLOS_MAX ? esperaLarga : esperas[Math.min(fallos, esperas.length - 1)];
        fallos++;
        temporizador = setTimeout(arrancar, ms);
    }
    function arrancar() {
        temporizador = null;
        if (parado)
            return;
        const textosB64 = Buffer.from(JSON.stringify(textosActuales), 'utf8').toString('base64');
        const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', script, '-PadrePid', String(process.pid), '-Textos', textosB64];
        const desde = Date.now();
        let h;
        try {
            h = lanzar(powershell, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        }
        catch {
            programar();
            return;
        }
        hijo = h;
        h.stdin?.on?.('error', () => { });
        h.stderr?.on?.('data', () => { });
        let resto = '';
        h.stdout.setEncoding?.('utf8');
        h.stdout.on('data', (trozo) => {
            let texto = resto + trozo;
            let i;
            while ((i = texto.indexOf('\n')) >= 0) {
                const l = texto.slice(0, i).replace(/\r$/, '');
                texto = texto.slice(i + 1);
                if (l)
                    linea(l);
            }
            resto = texto.length > LINEA_MAX ? '' : texto;
        });
        let terminado = false;
        const alTerminar = () => {
            if (terminado)
                return;
            terminado = true;
            if (hijo === h)
                hijo = null;
            if (Date.now() - desde >= VIDA_ESTABLE)
                fallos = 0;
            programar();
        };
        h.on('close', alTerminar);
        h.on('error', alTerminar);
        // Lo último que se le dijo (también cuando es un relanzamiento).
        if (ultimoEstado)
            enviar(ultimoEstado);
        if (ultimoMotor)
            enviar(ultimoMotor);
        if (ultimasEntradas)
            enviar(ultimasEntradas);
        if (ultimoInicio)
            enviar(ultimoInicio);
        if (ultimoUi)
            enviar(ultimoUi);
    }
    arrancar();
    const enviarUi = (datos) => {
        ultimoUi = { t: 'ui', datos };
        enviar(ultimoUi);
    };
    return {
        estado(texto, icono = 'ok', { lineas = [], tooltip } = {}) {
            ultimoEstado = {
                t: 'estado',
                texto: recortar(texto, 200),
                icono: ['ok', 'aviso', 'error'].includes(icono) ? icono : 'ok',
                lineas: lineas.slice(0, 3).map((l) => recortar(l, 200)),
                tooltip: recortar(tooltip ?? texto, TOOLTIP_MAX),
            };
            enviar(ultimoEstado);
        },
        globo(titulo, texto) {
            enviar({ t: 'globo', titulo: recortar(titulo, 63), texto: recortar(texto, 255) });
        },
        motor(valor) {
            ultimoMotor = { t: 'motor', valor: String(valor) };
            enviar(ultimoMotor);
        },
        entradas({ actualizacion = '', avisos = 0, version = '' } = {}) {
            ultimasEntradas = {
                t: 'entradas',
                actualizacion: recortar(actualizacion, 200),
                avisos: Number.isSafeInteger(avisos) && avisos > 0 ? avisos : 0,
                version: recortar(version, 40),
            };
            enviar(ultimasEntradas);
        },
        inicio(activo) {
            ultimoInicio = { t: 'inicio', valor: activo === true };
            enviar(ultimoInicio);
        },
        textos(menu) {
            if (!menu || typeof menu !== 'object')
                return;
            textosActuales = menu;
            enviar({ t: 'textos', menu });
        },
        ui: enviarUi,
        actualizar: enviarUi,
        abrirVentana() {
            enviar({ t: 'abrir_ventana' });
        },
        parar() {
            if (finParar)
                return finParar;
            parado = true;
            if (temporizador)
                clearTimeout(temporizador);
            temporizador = null;
            const h = hijo;
            if (!h) {
                finParar = Promise.resolve();
                return finParar;
            }
            finParar = new Promise((resolver) => {
                const limite = setTimeout(() => {
                    // Por su PID (ChildProcess.kill), nunca por nombre: hay más PowerShell en el PC.
                    try {
                        h.kill();
                    }
                    catch {
                        // ya no estaba
                    }
                    resolver();
                }, esperaSalida);
                h.once('close', () => {
                    clearTimeout(limite);
                    resolver();
                });
            });
            try {
                h.stdin.write(`${JSON.stringify({ t: 'salir' })}\n`);
                h.stdin.end();
            }
            catch {
                // si no se puede escribir, el límite lo mata
            }
            return finParar;
        },
    };
}
/**
 * Abre una carpeta (`/root,"<ruta>"`) o enseña un archivo (`/select,"<ruta>"`) con el Explorador de Windows. La ruta va entre
 * comillas explícitas y con `windowsVerbatimArguments`: explorer.exe separa sus opciones por comas, y sin ellas una coma en la
 * ruta abriría otra carpeta. Una ruta con comillas no se abre (no puede existir en Windows).
 */
export function abrirRuta(ruta, { lanzar = spawn, esArchivo = (r) => { try {
    return statSync(r).isFile();
}
catch {
    return false;
} } } = {}) {
    const texto = String(ruta ?? '');
    if (!texto || texto.includes('"'))
        return;
    const explorador = join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'explorer.exe');
    const argumento = `${esArchivo(texto) ? '/select' : '/root'},"${texto}"`;
    try {
        const h = lanzar(explorador, [argumento], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
        h.on?.('error', () => { });
        h.unref?.();
    }
    catch (e) {
        log('aviso', `no se pudo abrir una ruta (${e?.code || 'ERROR'})`);
    }
}
