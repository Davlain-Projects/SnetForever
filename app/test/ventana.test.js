// Pruebas de la ventana WPF de configuración (app/ayudantes/ventana.ps1) y su integración con bandeja.ps1.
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
      claude: { estado: 'sin_sesion', version: '2.1.311', motivo: T.ui.pistas.sin_sesion, ruta: '', modelo: '' },
      codex: { estado: 'sin_instalar', version: '', motivo: T.ui.pistas.sin_instalar, ruta: '', modelo: '' },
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

test('ventana.ps1 usa WPF nativo, cancela Closing para ocultarse, sin animaciones y con tokens Forge Dark & Copper', () => {
  const ps1 = readFileSync(SCRIPT_VENTANA, 'ascii');
  assert.match(ps1, /PresentationFramework/);
  assert.match(ps1, /PresentationCore/);
  assert.match(ps1, /WindowsBase/);
  assert.match(ps1, /WindowsFormsIntegration/);
  assert.match(ps1, /ElementHost\]::EnableModelessKeyboardInterop/);
  assert.match(ps1, /Add_Closing/);
  assert.match(ps1, /\$e\.Cancel = \$true/);
  assert.match(ps1, /\$sender\.Hide\(\)/);
  assert.match(ps1, /\$v\.Show\(\)/);
  assert.match(ps1, /\$v\.Activate\(\)/);
  assert.match(ps1, /\$v\.Topmost = \$true/);
  assert.match(ps1, /\$v\.Topmost = \$false/);
  assert.doesNotMatch(ps1, /Storyboard|DoubleAnimation|ColorAnimation/i);
  assert.match(ps1, /#09090C/);
  assert.match(ps1, /#16161B/);
  assert.match(ps1, /#1F1F26/);
  assert.match(ps1, /#2F2F38/);
  assert.match(ps1, /#6A6A78/);
  assert.match(ps1, /#E6AC72/);
  assert.match(ps1, /#C97A40/);
  assert.match(ps1, /#1A2E1D/);
  assert.match(ps1, /#332614/);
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

test('ventana.ps1 -PruebaVentana aplica estado ES, layout WPF sin scroll, colores semanticos y campos de motores', { skip: process.platform !== 'win32' }, () => {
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
  assert.equal(v.wpf, true);
  assert.equal(v.sinScroll, true);
  assert.equal(v.titulo, TEXTOS_APP.es.ui.ventanaTitulo);
  assert.equal(v.miga, TEXTOS_APP.es.ui.miga);
  assert.equal(v.juego, TEXTOS_APP.es.juego.listo);
  assert.equal(v.idioma, TEXTOS_APP.es.ui.idiomaEs);
  assert.equal(v.motor, TEXTOS_APP.es.ui.motorAuto);
  assert.equal(v.motorCodigo, 'auto');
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
  assert.deepEqual(v.activos, {
    agy: true,
    t3: false,
    claude: false,
    codex: false,
  });
  assert.deepEqual(v.colores, {
    agy: '#1A2E1D',
    t3: '#332614',
    claude: '#332614',
    codex: '#1F1F26',
  });
  assert.equal(v.campos.agyRuta, 'C:\\tools\\agy.exe');
  assert.equal(v.campos.agyModelo, 'gemini-3-pro');
  assert.equal(v.campos.t3BaseDir, '~/.t3');
  assert.equal(v.campos.t3Proyecto, 'C:\\snf\\trabajo');
});

test('ventana.ps1 y bandeja.ps1 cambian en vivo de ES a EN sin reiniciar', { skip: process.platform !== 'win32' }, () => {
  const lineas = ejecutarPrueba([
    { t: 'ui', datos: estadoUiEjemplo('es') },
    { t: 'textos', menu: TEXTOS_APP.en.menu },
    { t: 'ui', datos: estadoUiEjemplo('en', { motorElegido: 't3', motorActivo: 't3', inicio: false, autoActualizar: true }) },
  ], TEXTOS_APP.es.menu);

  assert.equal(lineas[1].configurar, TEXTOS_APP.en.menu.configurarMotores);
  assert.equal(lineas[1].comprobar, TEXTOS_APP.en.menu.comprobar);
  const v = lineas[2];
  assert.equal(v.sinScroll, true);
  assert.equal(v.titulo, TEXTOS_APP.en.ui.ventanaTitulo);
  assert.equal(v.miga, TEXTOS_APP.en.ui.miga);
  assert.equal(v.idioma, TEXTOS_APP.en.ui.idiomaEn);
  assert.equal(v.motor, TEXTOS_APP.en.ui.motorT3);
  assert.equal(v.motorCodigo, 't3');
  assert.equal(v.comprobar, TEXTOS_APP.en.ui.comprobarBtn);
  assert.equal(v.probar, TEXTOS_APP.en.ui.probarBtn);
  assert.equal(v.guardar, TEXTOS_APP.en.ui.guardarBtn);
  assert.equal(v.vincularT3, TEXTOS_APP.en.ui.vincularT3Btn);
  assert.equal(v.inicio, false);
  assert.equal(v.autoActualizar, true);
  assert.equal(v.estados.agy, TEXTOS_APP.en.ui.estados.ok);
  assert.equal(v.estados.t3, TEXTOS_APP.en.ui.estados.sin_vincular);
  assert.equal(v.activos.t3, true);
  assert.equal(v.activos.agy, false);
});

test('ventana.ps1 puebla ComboBoxes de los 4 motores (AGY, T3 cascada, Claude, Codex) y recoge sus modelos al guardar', { skip: process.platform !== 'win32' }, () => {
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
  const catClaude = [
    { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5' },
    { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5' },
  ];
  const catCodex = [
    { id: 'gpt-6.2-sol', nombre: 'GPT-6.2 Sol' },
    { id: 'gpt-6.2-astra', nombre: 'GPT-6.2 Astra' },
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
      claude: {
        estado: 'ok',
        version: '2.1.311',
        motivo: TEXTOS_APP[idioma].ui.pistas.ok,
        ruta: 'C:\\tools\\claude.exe',
        modelo: '',
        modelos: catClaude.map((m) => m.id),
        catalogoModelos: catClaude,
      },
      codex: {
        estado: 'ok',
        version: '0.45.0',
        motivo: TEXTOS_APP[idioma].ui.pistas.ok,
        ruta: 'C:\\tools\\codex.cmd',
        modelo: '',
        modelos: catCodex.map((m) => m.id),
        catalogoModelos: catCodex,
      },
    },
  });

  // 1) Seleccionar modelos en los 4 motores + motor segmentado
  const l1 = ejecutarPrueba([
    { t: 'ui', datos: baseUi('es') },
    { t: 'prueba_ui', accion: 'seleccionar_motor', valor: 'claude' },
    { t: 'prueba_ui', accion: 'seleccionar_agy_modelo', indice: 1 },
    { t: 'prueba_ui', accion: 'seleccionar_t3_modelo', indice: 3 },
    { t: 'prueba_ui', accion: 'seleccionar_claude_modelo', indice: 1 },
    { t: 'prueba_ui', accion: 'seleccionar_codex_modelo', indice: 2 },
  ], TEXTOS_APP.es.menu);
  const v1 = l1[2];
  assert.equal(v1.sinScroll, true);
  assert.equal(v1.motorCodigo, 'claude');
  assert.equal(v1.motor, TEXTOS_APP.es.ui.motorClaude);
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
  assert.deepEqual(v1.combos.claudeModelos, [
    TEXTOS_APP.es.ui.modeloClaudeAuto,
    'Claude Opus 5.5',
    'Claude Sonnet 5.5',
  ]);
  assert.deepEqual(v1.combos.codexModelos, [
    TEXTOS_APP.es.ui.modeloCodexAuto,
    'GPT-6.2 Sol',
    'GPT-6.2 Astra',
  ]);
  assert.equal(v1.configRecogida.agy.modelo, 'gemini-4-neon-high');
  assert.equal(v1.configRecogida.t3.proveedor, 'claudeAgent');
  assert.equal(v1.configRecogida.t3.modelo, 'claude-opus-5-5');
  assert.equal(v1.configRecogida.claude.modelo, 'claude-opus-5-5');
  assert.equal(v1.configRecogida.codex.modelo, 'gpt-6.2-astra');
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

  // 3) Cambio en vivo ES -> EN actualiza etiquetas de los 4 ComboBox y la pista de T3
  const l3 = ejecutarPrueba([
    { t: 'ui', datos: baseUi('es') },
    { t: 'ui', datos: baseUi('en') },
  ], TEXTOS_APP.es.menu);
  const v3 = l3[2];
  assert.equal(v3.combos.agyModelos[0], TEXTOS_APP.en.ui.modeloAgyAuto);
  assert.equal(v3.combos.claudeModelos[0], TEXTOS_APP.en.ui.modeloClaudeAuto);
  assert.equal(v3.combos.codexModelos[0], TEXTOS_APP.en.ui.modeloCodexAuto);
  assert.deepEqual(v3.combos.t3Suscripciones, [
    TEXTOS_APP.en.ui.t3SuscripcionAuto,
    'Antigravity (2 models)',
    'Claude (1 model)',
  ]);
  assert.match(v3.hints.t3, /Enabled subscriptions: Antigravity, Claude/);
});
