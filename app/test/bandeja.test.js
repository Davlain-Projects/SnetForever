// Pruebas unitarias de bandeja.mjs: acciones del menú y de la ventana, textos en vivo y relanzamiento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { lanzarBandeja } from '../src/bandeja.mjs';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (cond, ms = 2000) => {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('tiempo agotado');
    await esperar(10);
  }
};

function hijoFalso() {
  const hijo = new EventEmitter();
  hijo.stdin = new PassThrough();
  hijo.stdout = new PassThrough();
  hijo.stderr = new PassThrough();
  hijo.pid = 9001;
  hijo.escrito = [];
  hijo.stdin.on('data', (d) => hijo.escrito.push(...d.toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))));
  hijo.stdin.on('end', () => setImmediate(() => hijo.emit('close', 0)));
  hijo.kill = () => {
    setImmediate(() => hijo.emit('close', null));
    return true;
  };
  return hijo;
}

test('lanzarBandeja reenvía acciones de la ventana de ajustes y descarta acciones TATI eliminadas', async () => {
  const hijo = hijoFalso();
  const eventos = [];
  const b = lanzarBandeja({
    lanzar: () => hijo,
    alMenu: (accion, valor) => eventos.push([accion, valor]),
  });

  const payloadT3 = { t: 'ui', accion: 'vincular_t3', ruta: '', baseDir: '~/.t3', proyecto: 'C:\\work', proveedor: '', modelo: '' };
  const payloadCfg = {
    t: 'ui',
    accion: 'guardar_config_motores',
    agy: { ruta: 'C:\\agy.exe', modelo: 'fast' },
    t3: { ruta: '', baseDir: '~/.t3', proyecto: '', proveedor: '', modelo: '' },
    claude: { ruta: '', modelo: 'claude-sonnet-5-5' },
    codex: { ruta: '', modelo: 'gpt-6.2-sol' },
  };

  hijo.stdout.write([
    JSON.stringify({ t: 'menu', accion: 'abrir_ventana' }),
    JSON.stringify({ t: 'menu', accion: 'motor', valor: 'agy' }),
    JSON.stringify({ t: 'menu', accion: 'cerebro', valor: 'tati' }),
    JSON.stringify({ t: 'menu', accion: 'complemento_tati' }),
    JSON.stringify({ t: 'ui', accion: 'cambiar_idioma', valor: 'en' }),
    JSON.stringify({ t: 'ui', accion: 'elegir_motor', valor: 't3' }),
    JSON.stringify({ t: 'ui', accion: 'probar_ia_ventana' }),
    JSON.stringify({ t: 'ui', accion: 'cambiar_inicio', valor: true }),
    JSON.stringify({ t: 'ui', accion: 'cambiar_auto_actualizar', valor: false }),
    JSON.stringify({ t: 'ui', accion: 'abrir_datos' }),
    JSON.stringify({ t: 'ui', accion: 'abrir_guias' }),
    JSON.stringify({ t: 'ui', accion: 'abrir_registro' }),
    JSON.stringify({ t: 'ui', accion: 'buscar_actualizaciones' }),
    JSON.stringify(payloadT3),
    JSON.stringify(payloadCfg),
    '',
  ].join('\n'));

  await esperar(30);
  assert.deepEqual(eventos, [
    ['abrir_ventana', undefined],
    ['motor', 'agy'],
    ['cambiar_idioma', 'en'],
    ['elegir_motor', 't3'],
    ['probar_ia_ventana', undefined],
    ['cambiar_inicio', true],
    ['cambiar_auto_actualizar', false],
    ['abrir_datos', undefined],
    ['abrir_guias', undefined],
    ['abrir_registro', undefined],
    ['buscar_actualizaciones', undefined],
    ['vincular_t3', payloadT3],
    ['guardar_config_motores', payloadCfg],
  ]);
  await b.parar();
});

test('lanzarBandeja envía textos(), ui()/actualizar() y abrirVentana(), y recuerda textos y ui al relanzar', async () => {
  const hijos = [];
  const argsLanzados = [];
  const b = lanzarBandeja({
    textos: { configurarMotores: 'Configurar motores…' },
    esperas: [5, 5],
    lanzar: (_cmd, args) => {
      argsLanzados.push(args);
      const h = hijoFalso();
      hijos.push(h);
      return h;
    },
  });

  b.textos({ configurarMotores: 'Configure engines…' });
  b.actualizar({ idioma: 'en', motorElegido: 'agy' });
  b.abrirVentana();
  await esperar(20);

  assert.deepEqual(hijos[0].escrito[0], { t: 'textos', menu: { configurarMotores: 'Configure engines…' } });
  assert.deepEqual(hijos[0].escrito[1], { t: 'ui', datos: { idioma: 'en', motorElegido: 'agy' } });
  assert.deepEqual(hijos[0].escrito[2], { t: 'abrir_ventana' });

  hijos[0].emit('close', 1);
  await hasta(() => hijos.length === 2);
  await esperar(20);

  const b64 = argsLanzados[1][argsLanzados[1].indexOf('-Textos') + 1];
  assert.deepEqual(JSON.parse(Buffer.from(b64, 'base64').toString('utf8')), { configurarMotores: 'Configure engines…' });
  assert.deepEqual(hijos[1].escrito[0], { t: 'ui', datos: { idioma: 'en', motorElegido: 'agy' } });
  await b.parar();
});
