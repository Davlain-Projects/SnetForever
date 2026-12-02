// Pruebas de la ventana de configuración (app/ayudantes/ventana.ps1) y su integración con bandeja.ps1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SCRIPT_BANDEJA, SCRIPT_VENTANA } from '../src/bandeja.mjs';
import { POWERSHELL } from '../src/captura.mjs';
import { TEXTOS_APP } from '../src/textos.mjs';
import { infraccionesPs1 } from './cumplimiento.test.js';

function ejecutarPrueba(mensajes, textos, { ventana = true } = {}) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', SCRIPT_BANDEJA, '-Prueba'];
  if (ventana) args.push('-PruebaVentana');
  if (textos) args.push('-Textos', Buffer.from(JSON.stringify(textos), 'utf8').toString('base64'));
  if (mensajes) args.push('-PruebaMensajes', Buffer.from(mensajes.map((m) => JSON.stringify(m)).join('\n'), 'utf8').toString('base64'));
  const r = spawnSync(POWERSHELL, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000 });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.equal(r.stderr.trim(), '', `stderr inesperado: ${r.stderr}`);
  return r.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}

function estadoUiEjemplo(idioma, extra = {}) {
  const T = TEXTOS_APP[idioma];
  return {
    version: '0.7.0',
    idioma,
    idiomaEfectivo: idioma,
    juego: { texto: T.juego.listo, estado: 'ok' },
    motorElegido: 'auto',
    motorActivo: 'agy',
    inicio: true,
    autoActualizar: false,
    comprobando: false,
    probando: false,
    vinculandoT3: false,
    banner: { tipo: 'ok', texto: T.ui.pruebaOk('AGY (Antigravity)', 320, 'OK') },
    forzarCampos: true,
    motores: {
      agy: { estado: 'ok', version: '1.5.20', motivo: T.ui.pistas.ok, ruta: 'C:\\tools\\agy.exe', modelo: 'gemini-3-pro' },
      t3: { estado: 'sin_vincular', version: '0.9.1', motivo: T.ui.pistas.sin_vincular, ruta: '', baseDir: '~/.t3', proyecto: 'C:\\snf\\trabajo', proveedor: '', modelo: '' },
      claude: { estado: 'sin_sesion', version: '2.1.311', motivo: T.ui.pistas.sin_sesion, ruta: '' },
      codex: { estado: 'sin_instalar', version: '', motivo: T.ui.pistas.sin_instalar, ruta: '' },
    },
    textos: T.ui,
    ...extra,
  };
}

test('ventana.ps1 y bandeja.ps1 son solo ASCII de 7 bits y cumplen todas las reglas de cumplimiento', () => {
  for (const ruta of [SCRIPT_BANDEJA, SCRIPT_VENTANA]) {
    const bytes = readFileSync(ruta);
    assert.ok(bytes.every((b) => b < 0x80), `${ruta} tiene caracteres fuera de ASCII 7-bit`);
    const texto = bytes.toString('ascii');
    assert.deepEqual(infraccionesPs1(texto), [], `${ruta} incumple reglas PS1`);
  }
});

test('ventana.ps1 cancela UserClosing para ocultarse sin matar la app y usa paleta Forge Dark & Copper', () => {
  const ps1 = readFileSync(SCRIPT_VENTANA, 'ascii');
  assert.match(ps1, /CloseReason\]::UserClosing/);
  assert.match(ps1, /\$e\.Cancel = \$true/);
  assert.match(ps1, /\$sender\.Hide\(\)/);
  assert.match(ps1, /\$v\.Show\(\)/);
  assert.match(ps1, /FormWindowState\]::Normal/);
  assert.match(ps1, /\$v\.Activate\(\)/);
  assert.match(ps1, /\$v\.BringToFront\(\)/);
  assert.match(ps1, /#18181B/);
  assert.match(ps1, /#222227/);
  assert.match(ps1, /#C87D4B/);
  assert.match(ps1, /#2E7D32/);
  assert.match(ps1, /#B45309/);
  assert.match(ps1, /#52525B/);
});

test('bandeja.ps1 carga ventana.ps1 por dot-sourcing, abre la ventana con clic izquierdo y no tiene TATI', () => {
  const ps1 = readFileSync(SCRIPT_BANDEJA, 'ascii');
  assert.match(ps1, /\.\s+"\$PSScriptRoot\\ventana\.ps1"/);
  assert.match(ps1, /MouseButtons\]::Left/);
  assert.match(ps1, /Add_DoubleClick/);
  assert.match(ps1, /FontStyle\]::Bold/);
  assert.match(ps1, /@'auto'|@\(\s*'auto',\s*'agy',\s*'t3',\s*'claude',\s*'codex'\s*\)/);
  assert.doesNotMatch(ps1, /cerebro|complemento_tati|puenteTati/i);
});

test('ventana.ps1 -PruebaVentana aplica estado ES, colores de estado y campos de motores', { skip: process.platform !== 'win32' }, () => {
  const lineas = ejecutarPrueba([
    { t: 'motor', valor: 'agy' },
    { t: 'ui', datos: estadoUiEjemplo('es') },
  ], TEXTOS_APP.es.menu);

  assert.deepEqual(lineas[0], { t: 'listo' });
  assert.equal(lineas[1].t, 'entradas_listas');
  assert.equal(lineas[1].n, 26);
  assert.equal(lineas[1].configurar, TEXTOS_APP.es.menu.configurarMotores);
  assert.equal(lineas[1].comprobar, TEXTOS_APP.es.menu.comprobar);

  const v = lineas[2];
  assert.equal(v.t, 'ventana_lista');
  assert.equal(v.titulo, TEXTOS_APP.es.ui.ventanaTitulo);
  assert.equal(v.idioma, TEXTOS_APP.es.ui.idiomaEs);
  assert.equal(v.motor, TEXTOS_APP.es.ui.motorAuto);
  assert.equal(v.comprobar, TEXTOS_APP.es.ui.comprobarBtn);
  assert.equal(v.probar, TEXTOS_APP.es.ui.probarBtn);
  assert.equal(v.guardar, TEXTOS_APP.es.ui.guardarBtn);
  assert.equal(v.vincularT3, TEXTOS_APP.es.ui.vincularT3Btn);
  assert.equal(v.inicio, true);
  assert.equal(v.autoActualizar, false);
  assert.match(v.banner, /0,3 s/);
  assert.match(v.banner, /tiempo total del agente/);
  assert.deepEqual(v.estados, {
    agy: TEXTOS_APP.es.ui.estados.ok,
    t3: TEXTOS_APP.es.ui.estados.sin_vincular,
    claude: TEXTOS_APP.es.ui.estados.sin_sesion,
    codex: TEXTOS_APP.es.ui.estados.sin_instalar,
  });
  assert.deepEqual(v.colores, {
    agy: '#2E7D32',
    t3: '#B45309',
    claude: '#B45309',
    codex: '#52525B',
  });
  assert.deepEqual(v.campos, {
    agyRuta: 'C:\\tools\\agy.exe',
    agyModelo: 'gemini-3-pro',
    t3BaseDir: '~/.t3',
    t3Proyecto: 'C:\\snf\\trabajo',
  });
});

test('ventana.ps1 y bandeja.ps1 cambian en vivo de ES a EN sin reiniciar', { skip: process.platform !== 'win32' }, () => {
  const lineas = ejecutarPrueba([
    { t: 'ui', datos: estadoUiEjemplo('es') },
    { t: 'textos', menu: TEXTOS_APP.en.menu },
    { t: 'ui', datos: estadoUiEjemplo('en', { motorElegido: 't3', inicio: false, autoActualizar: true }) },
  ], TEXTOS_APP.es.menu);

  assert.equal(lineas[1].configurar, TEXTOS_APP.en.menu.configurarMotores);
  assert.equal(lineas[1].comprobar, TEXTOS_APP.en.menu.comprobar);
  const v = lineas[2];
  assert.equal(v.titulo, TEXTOS_APP.en.ui.ventanaTitulo);
  assert.equal(v.idioma, TEXTOS_APP.en.ui.idiomaEn);
  assert.equal(v.motor, TEXTOS_APP.en.ui.motorT3);
  assert.equal(v.comprobar, TEXTOS_APP.en.ui.comprobarBtn);
  assert.equal(v.probar, TEXTOS_APP.en.ui.probarBtn);
  assert.equal(v.guardar, TEXTOS_APP.en.ui.guardarBtn);
  assert.equal(v.vincularT3, TEXTOS_APP.en.ui.vincularT3Btn);
  assert.equal(v.inicio, false);
  assert.equal(v.autoActualizar, true);
  assert.equal(v.estados.agy, TEXTOS_APP.en.ui.estados.ok);
  assert.equal(v.estados.t3, TEXTOS_APP.en.ui.estados.sin_vincular);
});

test('ventana.ps1 puebla ComboBox de AGY, filtra en cascada Suscripción -> Modelo en T3 y recoge proveedor+modelo al guardar', { skip: process.platform !== 'win32' }, () => {
  const subs = [
    {
      id: 'antigravity',
      nombre: 'Antigravity',
      driver: 'antigravity',
      modelos: [
        { id: 'gemini-4-neon', nombre: 'Gemini 4 Neon', porDefecto: true },
        { id: 'gemini-4-carbon', nombre: 'Gemini 4 Carbon', porDefecto: false },
      ],
    },
    {
      id: 'claudeAgent',
      nombre: 'Claude',
      driver: 'claudeAgent',
      modelos: [
        { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5', porDefecto: true },
      ],
    },
  ];
  const catT3 = [
    { id: 'antigravity/gemini-4-neon', nombre: 'Antigravity · Gemini 4 Neon', proveedor: 'antigravity', etiquetaProveedor: 'Antigravity', modelo: 'gemini-4-neon', porDefecto: true },
    { id: 'antigravity/gemini-4-carbon', nombre: 'Antigravity · Gemini 4 Carbon', proveedor: 'antigravity', etiquetaProveedor: 'Antigravity', modelo: 'gemini-4-carbon' },
    { id: 'claudeAgent/claude-opus-5-5', nombre: 'Claude · Claude Opus 5.5', proveedor: 'claudeAgent', etiquetaProveedor: 'Claude', modelo: 'claude-opus-5-5', porDefecto: true },
  ];
  const catAgy = [
    { id: 'gemini-4-neon-high', nombre: 'Gemini 4 Neon (High)' },
    { id: 'claude-sonnet-4-6', nombre: 'Claude Sonnet 4.6' },
  ];

  const baseUi = (idioma) => estadoUiEjemplo(idioma, {
    motores: {
      agy: {
        estado: 'ok',
        version: '1.5.20',
        motivo: TEXTOS_APP[idioma].ui.pistas.ok,
        ruta: 'C:\\tools\\agy.exe',
        modelo: '',
        modelos: catAgy.map((m) => m.id),
        catalogoModelos: catAgy,
      },
      t3: {
        estado: 'ok',
        version: '0.1.14',
        motivo: TEXTOS_APP[idioma].ui.t3SuscripcionesHint('Antigravity, Claude'),
        ruta: '',
        baseDir: '~/.t3',
        proyecto: '',
        proveedor: '',
        modelo: '',
        vinculado: true,
        suscripciones: subs,
        catalogoModelos: catT3,
      },
      claude: { estado: 'sin_instalar', version: '', motivo: '', ruta: '' },
      codex: { estado: 'sin_instalar', version: '', motivo: '', ruta: '' },
    },
  });

  // 1) Con suscripción Automática: elegir modelo del catálogo combinado fija proveedor y modelo al guardar
  const l1 = ejecutarPrueba([
    { t: 'ui', datos: baseUi('es') },
    { t: 'prueba_ui', accion: 'seleccionar_agy_modelo', indice: 1 },
    { t: 'prueba_ui', accion: 'seleccionar_t3_modelo', indice: 3 },
  ], TEXTOS_APP.es.menu);
  const v1 = l1[2];
  assert.deepEqual(v1.combos.agyModelos, [
    TEXTOS_APP.es.ui.modeloAgyAuto,
    'Gemini 4 Neon (High)',
    'Claude Sonnet 4.6',
  ]);
  assert.equal(v1.campos.agyModelo, 'gemini-4-neon-high');
  assert.deepEqual(v1.combos.t3Suscripciones, [
    TEXTOS_APP.es.ui.t3SuscripcionAuto,
    'Antigravity (2 modelos)',
    'Claude (1 modelo)',
  ]);
  assert.deepEqual(v1.combos.t3Modelos, [
    TEXTOS_APP.es.ui.t3ModeloAuto,
    'Antigravity · Gemini 4 Neon',
    'Antigravity · Gemini 4 Carbon',
    'Claude · Claude Opus 5.5',
  ]);
  assert.equal(v1.configRecogida.agy.modelo, 'gemini-4-neon-high');
  assert.equal(v1.configRecogida.t3.proveedor, 'claudeAgent');
  assert.equal(v1.configRecogida.t3.modelo, 'claude-opus-5-5');
  assert.match(v1.hints.t3, /Suscripciones habilitadas: Antigravity, Claude/);

  // 2) Cambiar suscripción a Antigravity filtra cmbT3Modelo solo a sus modelos
  const l2 = ejecutarPrueba([
    { t: 'ui', datos: baseUi('es') },
    { t: 'prueba_ui', accion: 'seleccionar_t3_sub', indice: 1 },
    { t: 'prueba_ui', accion: 'seleccionar_t3_modelo', indice: 2 },
  ], TEXTOS_APP.es.menu);
  const v2 = l2[2];
  assert.deepEqual(v2.combos.t3Modelos, [
    TEXTOS_APP.es.ui.t3ModeloPorDefectoSuscripcion,
    'Gemini 4 Neon',
    'Gemini 4 Carbon',
  ]);
  assert.equal(v2.configRecogida.t3.proveedor, 'antigravity');
  assert.equal(v2.configRecogida.t3.modelo, 'gemini-4-carbon');

  // 3) Cambio en vivo ES -> EN actualiza etiquetas de los ComboBox y la pista de T3
  const l3 = ejecutarPrueba([
    { t: 'ui', datos: baseUi('es') },
    { t: 'ui', datos: baseUi('en') },
  ], TEXTOS_APP.es.menu);
  const v3 = l3[2];
  assert.equal(v3.combos.agyModelos[0], TEXTOS_APP.en.ui.modeloAgyAuto);
  assert.deepEqual(v3.combos.t3Suscripciones, [
    TEXTOS_APP.en.ui.t3SuscripcionAuto,
    'Antigravity (2 models)',
    'Claude (1 model)',
  ]);
  assert.match(v3.hints.t3, /Enabled subscriptions: Antigravity, Claude/);
});
