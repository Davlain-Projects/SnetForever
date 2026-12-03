// Paridad TSM para las dos páginas de /snet c (Principal): Dashboard y Contabilidad.
import assert from 'node:assert/strict';
import { aLua } from '../src/lua-js.js';
import { nuevaMaquina, sinErrores, testConComercio as test } from './ayuda.js';

const JUGADOR = { nombre: 'Zula', reino: 'Normal', faccion: 'Horde', clase: 'MAGE', idioma: 'esES', nivel: 35 };
const EN = { ...JUGADOR, idioma: 'enUS' };
const PANTALLA = { ancho: 1424, alto: 805 };
const P = 'SnetForever.Principal';
const DASH = 'SnetForever.PrincipalDashboard';
const CONT = 'SnetForever.PrincipalContabilidad';

const LINO = 2589;
const LANA = 2592;
const SEDA = 4306;
const HIERBA = 2447;
const NOW = 1790000000;
const DAY = 86400;

const aHex = (c) => c.slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const sinColores = (s) => String(s ?? '').replace(/\|c[0-9a-fA-F]{8}/g, '').replace(/\|r/g, '');
const texto = (m, clave) => m.lua(`SnetForever.L.t(${aLua(clave)})`);

function prepararMaquina(opciones = {}) {
  const m = nuevaMaquina({ jugador: JUGADOR, pantalla: PANTALLA, ...opciones });
  m.itemInfo(LINO, { nombre: 'Paño de lino', calidad: 1, apilado: 20, precio: 13 });
  m.itemInfo(LANA, { nombre: 'Paño de lana', calidad: 2, apilado: 20, precio: 33 });
  m.itemInfo(SEDA, { nombre: 'Paño de seda', calidad: 3, apilado: 20, precio: 150 });
  m.itemInfo(HIERBA, { nombre: 'Flor de paz', calidad: 1, apilado: 20, precio: 10 });
  m.lua(`
    local precios = {
      [${LINO}] = { normal = 500, precio = 400 },
      [${LANA}] = { normal = 1200, precio = 900 },
      [${SEDA}] = { normal = 2500, precio = 2000 },
      [${HIERBA}] = { normal = 300, precio = 250 },
    }
    local regionales = { [${LINO}] = 600, [${LANA}] = 1500, [${SEDA}] = 3000, [${HIERBA}] = 350 }
    SnetForever.Precios.de = function(id) return precios[id] end
    SnetForever.Precios.regional = function(id) return regionales[id] end
  `);
  return m;
}

function sembrarInventarioYLedger(m) {
  m.bolsa(0, 1, { id: LINO, n: 10 });
  m.bolsa(0, 2, { id: LANA, n: 5 });
  m.lua(`
    SnetForever.Guardado.preparar()
    SnetForeverCuenta.comercio.inventario = {
      v = 2,
      pj = {
        ["Zula-Normal"] = {
          nombre = "Zula", reino = "Normal", clase = "MAGE",
          bolsas = { [${LINO}] = 10, [${LANA}] = 5 },
          banco = { [${LINO}] = 20 },
          correo = { [${LINO}] = 4 },
        },
        ["Alter-Normal"] = {
          nombre = "Alter", reino = "Normal", clase = "WARRIOR",
          bolsas = { [${LINO}] = 6, [${SEDA}] = 2 },
          banco = { [${LINO}] = 10 },
          correo = {},
        },
        ["Lejano-OtroReino"] = {
          nombre = "Lejano", reino = "OtroReino", clase = "ROGUE",
          bolsas = { [${LINO}] = 999, [${HIERBA}] = 50 },
          banco = {}, correo = {},
        },
      },
      bancoCuenta = { objetos = { [${LINO}] = 5, [${SEDA}] = 3 }, hora = ${NOW}, reino = "Normal" },
    }
    SnetForever.InventarioCuenta.olvidarOrden()

    SnetForeverCuenta.comercio.ledger = {
      ["Zula-Normal"] = {
        { kind = "purchase", name = "Paño de lino", item = ${LINO}, quantity = 10, gross = 4000, expires = ${NOW - 20 * DAY}, seen = ${NOW - 20 * DAY} },
        { kind = "purchase", name = "Paño de lino", item = ${LINO}, quantity = 10, gross = 6000, expires = ${NOW - 3 * DAY}, seen = ${NOW - 3 * DAY} },
        { kind = "sale", name = "Paño de lino", item = ${LINO}, quantity = 8, gross = 6400, deposit = 100, fee = 320, net = 6180, expires = ${NOW - 2 * DAY}, seen = ${NOW - 2 * DAY} },
        { kind = "purchase", name = "Paño de lana", item = ${LANA}, quantity = 4, gross = 8000, expires = ${NOW - 10 * DAY}, seen = ${NOW - 10 * DAY} },
        { kind = "sale", name = "Paño de lana", item = ${LANA}, quantity = 4, gross = 6000, deposit = 200, fee = 300, net = 5900, expires = ${NOW - 12 * 3600}, seen = ${NOW - 12 * 3600} },
        { kind = "expired", name = "Paño de seda", item = ${SEDA}, quantity = 3, expires = ${NOW - 4 * DAY}, seen = ${NOW - 4 * DAY} },
        { kind = "cancelled", name = "Flor de paz", item = ${HIERBA}, quantity = 2, expires = ${NOW - 40 * DAY}, seen = ${NOW - 40 * DAY} },
        { kind = "purchase", name = "Polvo extraño", quantity = 5, gross = 2500, expires = ${NOW - 2 * DAY}, seen = ${NOW - 2 * DAY} },
        { kind = "sale", name = "Polvo extraño", quantity = 5, gross = 5000, deposit = 50, fee = 250, net = 4800, expires = ${NOW - 6 * 3600}, seen = ${NOW - 6 * 3600} },
      },
    }
  `);
}

function contarOnUpdate(m, raizExpr) {
  return m.lua(`(function()
    local vistos, n = {}, 0
    local function andar(f)
      if not f or vistos[f] then return end
      vistos[f] = true
      if f.GetScript and f:GetScript("OnUpdate") then n = n + 1 end
      if f.GetChildren then
        for _, h in ipairs({f:GetChildren()}) do andar(h) end
      end
    end
    andar(${raizExpr})
    return n
  end)()`);
}

// ---------------------------------------------------------------------------------------------------
// Apertura en español e inglés + cambio de idioma en vivo
// ---------------------------------------------------------------------------------------------------

test('Dashboard y Contabilidad abren en español e inglés y cambian de idioma sin errores', () => {
  for (const [jugador, esperado] of [
    [JUGADOR, { dash: 'Oro y comercio', act: 'Actividad reciente', navInv: 'Inventario', navResale: 'Ingresos · Reventas' }],
    [EN, { dash: 'Gold & Trading', act: 'Recent Activity', navInv: 'Inventory', navResale: 'Revenue · Resale' }],
  ]) {
    const m = prepararMaquina({ jugador });
    m.lua(`${P}.abrir("dashboard")`);
    assert.equal(m.lua(`${DASH}.pagina.goldTitle:GetText()`), esperado.dash);
    assert.equal(m.lua(`${DASH}.pagina.activityTitle:GetText()`), esperado.act);
    assert.equal(m.lua(`${DASH}.pagina.activityEmpty:GetText()`), texto(m, 'PRINCIPAL_DASH_NO_ACTIVITY'));

    m.lua(`${P}.elegir("contabilidad")`);
    assert.equal(m.lua(`${CONT}.seccion`), 'inventario');
    assert.equal(m.lua(`${CONT}.pagina.navButtons.inventario.texto:GetText()`), esperado.navInv);
    assert.equal(m.lua(`${CONT}.pagina.navButtons.reventas.texto:GetText()`), esperado.navResale);
    sinErrores(m);
  }

  // Cambio de idioma en caliente con ambas páginas ya creadas.
  const m = prepararMaquina();
  m.lua(`${P}.abrir("dashboard"); ${P}.elegir("contabilidad")`);
  m.lua('SnetForever.Ajustes.set("idioma", "en")');
  assert.equal(m.lua(`${DASH}.pagina.goldTitle:GetText()`), 'Gold & Trading');
  assert.equal(m.lua(`${CONT}.pagina.navButtons.inventario.texto:GetText()`), 'Inventory');
  assert.equal(m.lua(`${CONT}.pagina.valueLabel:GetText()`), 'Value source:');
  m.lua('SnetForever.Ajustes.set("idioma", "es")');
  assert.equal(m.lua(`${DASH}.pagina.goldTitle:GetText()`), 'Oro y comercio');
  assert.equal(m.lua(`${CONT}.pagina.navButtons.inventario.texto:GetText()`), 'Inventario');
  sinErrores(m);
});

// ---------------------------------------------------------------------------------------------------
// Contabilidad: 7 secciones, inventario, valoración, reventas, filtros, combate, tooltips, eventos
// ---------------------------------------------------------------------------------------------------

test('Contabilidad: las 7 secciones del menú lateral cambian de vista, resaltan la activa y muestran los controles contextuales', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.lua(`${P}.abrir("contabilidad")`);

  const acento = aHex(m.lua('SnetForever.Tema.color("acento")'));
  const secciones = ['inventario', 'ventas', 'reventas', 'compras', 'caducadas', 'canceladas', 'todos'];
  for (const sec of secciones) {
    m.lua(`${CONT}.pagina.navButtons.${sec}:Click("LeftButton")`);
    assert.equal(m.lua(`${CONT}.seccion`), sec);
    assert.equal(aHex(m.lua(`{${CONT}.pagina.navButtons.${sec}.texto:GetTextColor()}`)), acento, `${sec} en acento`);
    assert.equal(m.lua(`${CONT}.pagina.navButtons.${sec}.fondo:IsShown()`), true, `${sec} fondo elegida`);
    const esInv = sec === 'inventario';
    assert.equal(m.lua(`${CONT}.pagina.valueSource:IsShown()`), esInv);
    assert.equal(m.lua(`${CONT}.pagina.periodFilter:IsShown()`), !esInv);
  }
  sinErrores(m);
});

test('Contabilidad › Inventario: agrega personaje actual, alters, banco de cuenta y subastas; excluye otros reinos y cambia fuente de valor', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  // Simulamos subastas activas publicadas vía MisSubastas.publicadas
  m.lua(`
    local origPub = SnetForever.MisSubastas.publicadas
    local origLista = SnetForever.MisSubastas.lista
    SnetForever.MisSubastas.publicadas = function(id)
      if id == ${LINO} then return 3 end
      if id == ${HIERBA} then return 7 end
      return origPub(id)
    end
    SnetForever.MisSubastas.lista = function()
      return {
        { item = ${LINO}, cantidad = 3, vendida = false },
        { item = ${HIERBA}, cantidad = 7, vendida = false },
      }
    end
  `);

  m.lua(`${P}.abrir("contabilidad")`);
  assert.equal(m.lua(`${CONT}.seccion`), 'inventario');

  const filas = m.lua(`(function()
    local t = ${CONT}.pagina.list
    local out = {}
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      out[r.item] = { total = r.total, bags = r.bags, banks = r.banks, mail = r.mail, alts = r.alts, ah = r.ah, value = r.value }
    end
    return out
  end)()`);

  // Paño de lino: 10 bolsas + (20 banco + 5 bancoCuenta) + 4 correo + (6+10 alters) + 3 AH = 58 (999 de OtroReino excluidos!)
  assert.deepEqual(filas[LINO], { total: 58, bags: 10, banks: 25, mail: 4, alts: 16, ah: 3, value: 58 * 500 });
  // Paño de lana: 5 bolsas -> 5 * 1200 = 6000
  assert.deepEqual(filas[LANA], { total: 5, bags: 5, banks: 0, mail: 0, alts: 0, ah: 0, value: 5 * 1200 });
  // Paño de seda: 3 bancoCuenta + 2 alters = 5 -> 5 * 2500 = 12500
  assert.deepEqual(filas[SEDA], { total: 5, bags: 0, banks: 3, mail: 0, alts: 2, ah: 0, value: 5 * 2500 });
  // Flor de paz: solo 7 en AH (los 50 de OtroReino excluidos!) -> 7 * 300 = 2100
  assert.deepEqual(filas[HIERBA], { total: 7, bags: 0, banks: 0, mail: 0, alts: 0, ah: 7, value: 7 * 300 });

  const totalMercado = 58 * 500 + 5 * 1200 + 5 * 2500 + 7 * 300;
  const pieMercado = sinColores(m.lua(`${CONT}.pagina.list.textoTotales:GetText()`));
  assert.match(pieMercado, /4 objetos/);
  assert.ok(pieMercado.includes(sinColores(m.lua(`SnetForever.Tema.dinero(${totalMercado})`))), pieMercado);

  // Cambiar fuente de valor a vendorsell (LINO=13, LANA=33, SEDA=150, HIERBA=10)
  m.lua(`${CONT}.pagina.valueSource.snfOpciones.set("vendorsell")`);
  const valorLinoVendedor = m.lua(`(function()
    local t = ${CONT}.pagina.list
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      if r.item == ${LINO} then return r.value end
    end
  end)()`);
  assert.equal(valorLinoVendedor, 58 * 13);
  const totalVendedor = 58 * 13 + 5 * 33 + 5 * 150 + 7 * 10;
  const pieVendedor = sinColores(m.lua(`${CONT}.pagina.list.textoTotales:GetText()`));
  assert.ok(pieVendedor.includes(sinColores(m.lua(`SnetForever.Tema.dinero(${totalVendedor})`))), pieVendedor);

  // Cambiar a snfregional() (LINO=600)
  m.lua(`${CONT}.pagina.valueSource.snfOpciones.set("snfregional()")`);
  const valorLinoReg = m.lua(`(function()
    local t = ${CONT}.pagina.list
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      if r.item == ${LINO} then return r.value end
    end
  end)()`);
  assert.equal(valorLinoReg, 58 * 600);

  // Hover tooltip (UIComercio.tooltipObjeto) y Shift/Ctrl-clic (UIComercio.clicModificado)
  m.lua(`
    BANCO.ttLlamado, BANCO.clicLlamado = nil, nil
    SnetForever.UIComercio.tooltipObjeto = function(_, datos) BANCO.ttLlamado = datos and datos.item; return true end
    SnetForever.UIComercio.clicModificado = function(_, item) BANCO.clicLlamado = item; return true end
    local f = ${CONT}.pagina.list.filas[1]
    f:GetScript("OnEnter")(f)
    ${CONT}.pagina.list:pulsarFila(f)
  `);
  assert.equal(typeof m.lua('BANCO.ttLlamado'), 'number');
  assert.equal(typeof m.lua('BANCO.clicLlamado'), 'number');
  sinErrores(m);
});

test('Contabilidad › Reventas: calcula compra media, venta media, ganancia media/total con color verde/rojo y agrupa sin itemID por nombre', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.lua(`${P}.abrir("contabilidad")`);
  m.lua(`${CONT}.elegir("reventas")`);

  const datos = m.lua(`(function()
    local t = ${CONT}.pagina.list
    local out = {}
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      out[r.clave] = { bought = r.bought, avgBuy = r.avgBuy, sold = r.sold, avgSell = r.avgSell, avgProfit = r.avgProfit, totalProfit = r.totalProfit }
    end
    return out
  end)()`);

  // LINO: comprados 20 por 10000 (media 500), vendidos 8 por 6400 (media 800) -> ganancia media +300, total 8*300 = +2400
  assert.deepEqual(datos[`i:${LINO}`], { bought: 20, avgBuy: 500, sold: 8, avgSell: 800, avgProfit: 300, totalProfit: 2400 });
  // LANA: comprados 4 por 8000 (media 2000), vendidos 4 por 6000 (media 1500) -> ganancia media -500, total 4*(-500) = -2000
  assert.deepEqual(datos[`i:${LANA}`], { bought: 4, avgBuy: 2000, sold: 4, avgSell: 1500, avgProfit: -500, totalProfit: -2000 });
  // Polvo extraño (sin itemID): comprados 5 por 2500 (500), vendidos 5 por 5000 (1000) -> +500 c/u, +2500 total
  assert.deepEqual(datos['n:polvo extraño'], { bought: 5, avgBuy: 500, sold: 5, avgSell: 1000, avgProfit: 500, totalProfit: 2500 });

  // Comprobar color verde en ganancia positiva y rojo en negativa dentro de las celdas pintadas
  const colores = m.lua(`(function()
    local t = ${CONT}.pagina.list
    local res = {}
    for _, f in ipairs(t.filas) do
      if f:IsShown() and f.fila then
        res[f.fila.clave] = f.celdas.totalProfit.texto:GetText()
      end
    end
    return res
  end)()`);
  assert.ok(colores[`i:${LINO}`].includes(m.lua('SnetForever.Tema.hex("verde")')), colores[`i:${LINO}`]);
  assert.ok(colores[`i:${LANA}`].includes(m.lua('SnetForever.Tema.hex("rojo")')), colores[`i:${LANA}`]);

  // Totales: 8 + 4 + 5 = 17 objetos revendidos, ganancia total = 2400 - 2000 + 2500 = +2900
  const pie = sinColores(m.lua(`${CONT}.pagina.list.textoTotales:GetText()`));
  assert.match(pie, /17 objetos revendidos/);
  assert.match(pie, /\+29s 00c/);
  sinErrores(m);
});

test('Contabilidad: filtros por palabra clave, grupo y periodo, timestamp seguro sin date() y foco seguro en combate', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.lua(`
    SnetForever.Arbol.crear("", "Telas")
    SnetForever.Arbol.poner("i:${LINO}", "Telas")
    SnetForever.Arbol.poner("i:${LANA}", "Telas")
  `);
  m.lua(`${P}.abrir("contabilidad")`);
  m.lua(`${CONT}.elegir("todos")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 9);

  // Filtro de periodo 7d: excluye compra de hace 20d, compra lana de hace 10d y cancelada de hace 40d -> quedan 6
  m.lua(`${CONT}.pagina.periodFilter.snfOpciones.set("7d")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 6);

  // Filtro de grupo "Telas": de los 6 de últimos 7 días, quedan los de LINO (2) y LANA (1) -> 3
  m.lua(`${CONT}.pagina.groupFilter.snfOpciones.set("Telas")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 3);

  // Filtro de palabra clave "lana": queda 1
  m.lua(`${CONT}.pagina.search:SetText("lana")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 1);

  // Sin función global date(): no lanza error al repintar timestamps
  m.lua(`
    local origDate = rawget(_G, "date")
    rawset(_G, "date", nil)
    ${CONT}.elegir("ventas")
    rawset(_G, "date", origDate)
  `);
  assert.ok(m.lua(`${CONT}.pagina.list:cuantas()`) >= 1);

  // Foco seguro en combate: en combate suelta el foco al intentarlo y PLAYER_REGEN_DISABLED limpia el foco activo
  m.lua(`${CONT}.pagina.search:SetFocus()`);
  assert.equal(m.lua(`${CONT}.pagina.search:HasFocus()`), true);
  m.jugador({ enCombate: true });
  m.disparar('PLAYER_REGEN_DISABLED');
  assert.equal(m.lua(`${CONT}.pagina.search:HasFocus()`), false, 'PLAYER_REGEN_DISABLED limpia el foco');
  m.lua(`${CONT}.pagina.search:SetFocus()`);
  assert.equal(m.lua(`${CONT}.pagina.search:HasFocus()`), false, 'sinTecladoEnCombate impide retener el foco en combate');

  // Limpiar eventos y comprobar que no hay OnUpdate en Contabilidad
  assert.equal(contarOnUpdate(m, `${CONT}.pagina`), 0, 'Contabilidad no debe tener ningún OnUpdate');
  sinErrores(m);
});

test('Contabilidad: refresco por eventos solo cuando está visible', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.lua(`${P}.abrir("contabilidad")`);
  m.lua(`${CONT}.elegir("ventas")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 3);

  // Con la ventana visible, SNF_TRADE_LEDGER repinta
  m.lua(`table.insert(SnetForeverCuenta.comercio.ledger["Zula-Normal"], {
    kind = "sale", name = "Paño de seda", item = ${SEDA}, quantity = 1, gross = 3000, deposit = 50, fee = 150, net = 2900, expires = ${NOW}, seen = ${NOW}
  }); SnetForever.Eventos.emitir("SNF_TRADE_LEDGER")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 4);

  // Oculta la página: emitir SNF_TRADE_LEDGER no cambia la tabla hasta volver a mostrar
  m.lua(`${P}.cerrar()`);
  m.lua(`table.insert(SnetForeverCuenta.comercio.ledger["Zula-Normal"], {
    kind = "sale", name = "Flor de paz", item = ${HIERBA}, quantity = 2, gross = 1000, deposit = 20, fee = 50, net = 970, expires = ${NOW}, seen = ${NOW}
  }); SnetForever.Eventos.emitir("SNF_TRADE_LEDGER")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 4, 'cerrada no repinta');
  m.lua(`${P}.abrir("contabilidad")`);
  assert.equal(m.lua(`${CONT}.pagina.list:cuantas()`), 5, 'al mostrar se actualiza');
  sinErrores(m);
});

// ---------------------------------------------------------------------------------------------------
// Dashboard: actividad reciente, KPIs, rangos de periodo, barras de flujo, resumen 3 columnas, sin OnUpdate
// ---------------------------------------------------------------------------------------------------

test('Dashboard: KPIs, cambio de rango (1D/7D/30D/Todo), barras proporcionales, resumen y actividad reciente (máx 12) sin OnUpdate', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.jugador({ dinero: 123456 });
  m.lua(`${P}.abrir("dashboard")`);

  const acento = aHex(m.lua('SnetForever.Tema.color("acento")'));
  assert.equal(m.lua(`${DASH}.periodo`), 'all');
  assert.equal(aHex(m.lua(`{${DASH}.pagina.rangeButtons.all.texto:GetTextColor()}`)), acento);

  // Actividad reciente: muestra los 9 movimientos y oculta el texto vacío
  assert.equal(m.lua(`${DASH}.pagina.activityEmpty:IsShown()`), false);
  const visibles = m.lua(`(function()
    local n = 0
    for _, r in ipairs(${DASH}.pagina.activityRows) do if r:IsShown() then n = n + 1 end end
    return n
  end)()`);
  assert.equal(visibles, 9);

  // KPI 1: ORO ACTUAL = 123456
  assert.equal(m.lua(`${DASH}.pagina.cards[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(123456)'));
  // KPI 2: VALOR EN INVENTARIO = LINO(55*500) + LANA(5*1200) + SEDA(5*2500) = 27500 + 6000 + 12500 = 46000
  assert.equal(m.lua(`${DASH}.pagina.cards[2].value:GetText()`), m.lua('SnetForever.Tema.dinero(46000)'));
  // KPI 5: MAYOR COMPRA (Todo) = 8000 (Paño de lana)
  assert.equal(m.lua(`${DASH}.pagina.cards[5].value:GetText()`), m.lua('SnetForever.Tema.dinero(8000)'));
  // KPI 6: MAYOR VENTA (Todo) = 6180 (Paño de lino net)
  assert.equal(m.lua(`${DASH}.pagina.cards[6].value:GetText()`), m.lua('SnetForever.Tema.dinero(6180)'));

  // Todo: ingresos = 6180 + 5900 + 4800 = 16880; gastos = 4000 + 6000 + 8000 + 2500 = 20500; balance = -3620
  assert.equal(m.lua(`${DASH}.pagina.summary.sales.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(16880)'));
  assert.equal(m.lua(`${DASH}.pagina.summary.expenses.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(20500)'));
  assert.match(sinColores(m.lua(`${DASH}.pagina.summary.profit.rows[1].value:GetText()`)), /-36s 20c/);
  // Comisiones y depósitos = (320+300+250) + (100+200+50) = 870 + 350 = 1220
  assert.equal(m.lua(`${DASH}.pagina.summary.profit.rows[3].value:GetText()`), m.lua('SnetForever.Tema.dinero(1220)'));

  // Barras proporcionales: gastos (20500) = 1.0, ingresos (16880/20500)
  assert.equal(m.lua(`${DASH}.pagina.cashflow.expenseRatio`), 1);
  assert.ok(Math.abs(m.lua(`${DASH}.pagina.cashflow.incomeRatio`) - (16880 / 20500)) < 1e-6);

  // Cambiar a rango 1D: solo entran venta LANA (5900, 12h) y venta Polvo extraño (4800, 6h) -> ingresos 10700, gastos 0!
  m.lua(`${DASH}.pagina.rangeButtons["1d"]:Click("LeftButton")`);
  assert.equal(m.lua(`${DASH}.periodo`), '1d');
  assert.equal(aHex(m.lua(`{${DASH}.pagina.rangeButtons["1d"].texto:GetTextColor()}`)), acento);
  assert.equal(m.lua(`${DASH}.pagina.summary.sales.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(10700)'));
  assert.equal(m.lua(`${DASH}.pagina.summary.expenses.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(0)'));
  assert.equal(m.lua(`${DASH}.pagina.cashflow.incomeRatio`), 1);
  assert.equal(m.lua(`${DASH}.pagina.cashflow.expenseRatio`), 0);
  assert.equal(m.lua(`${DASH}.pagina.cashflow.incomeBar:IsShown()`), true);
  assert.equal(m.lua(`${DASH}.pagina.cashflow.expenseBar:IsShown()`), false);
  assert.equal(m.lua(`${DASH}.pagina.cards[6].value:GetText()`), m.lua('SnetForever.Tema.dinero(5900)'));

  // Cambiar a 7D y 30D
  m.lua(`${DASH}.pagina.rangeButtons["7d"]:Click("LeftButton")`);
  assert.equal(m.lua(`${DASH}.pagina.summary.sales.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(16880)'));
  assert.equal(m.lua(`${DASH}.pagina.summary.expenses.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(8500)'));
  m.lua(`${DASH}.pagina.rangeButtons["30d"]:Click("LeftButton")`);
  assert.equal(m.lua(`${DASH}.pagina.summary.expenses.rows[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(20500)'));

  // Con más de 12 movimientos, la columna izquierda sigue limitada a 12
  m.lua(`
    for i = 1, 10 do
      table.insert(SnetForeverCuenta.comercio.ledger["Zula-Normal"], {
        kind = "sale", name = "Paño de lino", item = ${LINO}, quantity = 1, gross = 500, deposit = 0, fee = 25, net = 475, expires = ${NOW}, seen = ${NOW}
      })
    end
    SnetForever.Eventos.emitir("SNF_TRADE_LEDGER")
  `);
  const visiblesMax = m.lua(`(function()
    local n = 0
    for _, r in ipairs(${DASH}.pagina.activityRows) do if r:IsShown() then n = n + 1 end end
    return n
  end)()`);
  assert.equal(visiblesMax, 12);

  // PLAYER_MONEY actualiza ORO ACTUAL cuando está visible y NO cuando está cerrada
  m.jugador({ dinero: 500000 });
  m.disparar('PLAYER_MONEY');
  assert.equal(m.lua(`${DASH}.pagina.cards[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(500000)'));
  m.lua(`${P}.cerrar()`);
  m.jugador({ dinero: 777777 });
  m.disparar('PLAYER_MONEY');
  assert.equal(m.lua(`${DASH}.pagina.cards[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(500000)'), 'cerrada no repinta');
  m.lua(`${P}.abrir("dashboard")`);
  assert.equal(m.lua(`${DASH}.pagina.cards[1].value:GetText()`), m.lua('SnetForever.Tema.dinero(777777)'), 'al abrir se actualiza');

  // Cero OnUpdate en todo el Dashboard
  assert.equal(contarOnUpdate(m, `${DASH}.pagina`), 0, 'Dashboard no debe tener ningún OnUpdate');
  sinErrores(m);
});

test('Dashboard y Contabilidad distinguen bolsas vacías en vivo de una lectura no disponible', () => {
  const m = prepararMaquina();
  sembrarInventarioYLedger(m);
  m.lua(`${P}.abrir("dashboard")`);
  assert.equal(m.lua(`${DASH}.pagina.cards[2].value:GetText()`), m.lua('SnetForever.Tema.dinero(46000)'));

  // Vaciamos las bolsas en vivo sin tocar el snapshot guardado (pj["Zula-Normal"].bolsas):
  // debe bajar 10*500 + 5*1200 = 11000 (de 46000 a 35000) y en Contabilidad LINO.bags = 0 y LANA desaparece.
  m.bolsa(0, 1, null);
  m.bolsa(0, 2, null);
  m.disparar('BAG_UPDATE_DELAYED');
  assert.equal(m.lua(`${DASH}.pagina.cards[2].value:GetText()`), m.lua('SnetForever.Tema.dinero(35000)'));

  m.lua(`${P}.elegir("contabilidad")`);
  const filasVacias = m.lua(`(function()
    local t = ${CONT}.pagina.list
    local out = {}
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      out[r.item] = { total = r.total, bags = r.bags }
    end
    return out
  end)()`);
  assert.deepEqual(filasVacias[LINO], { total: 45, bags: 0 });
  assert.equal(filasVacias[LANA], undefined);

  // Si la API no puede leer huecos de bolsas (0 huecos), entonces sí usa el snapshot guardado.
  m.lua(`
    local origHuecos = SnetForever.API.huecosBolsa
    SnetForever.API.huecosBolsa = function() return 0 end
    ${P}.elegir("dashboard")
    BANCO.dashFallback = ${DASH}.pagina.cards[2].value:GetText()
    ${P}.elegir("contabilidad")
    local t = ${CONT}.pagina.list
    BANCO.contFallback = {}
    for i = 1, t:cuantas() do
      local r = t:fila(i)
      BANCO.contFallback[r.item] = { total = r.total, bags = r.bags }
    end
    SnetForever.API.huecosBolsa = origHuecos
  `);
  assert.equal(m.lua('BANCO.dashFallback'), m.lua('SnetForever.Tema.dinero(46000)'));
  assert.deepEqual(m.lua(`BANCO.contFallback[${LINO}]`), { total: 55, bags: 10 });
  assert.deepEqual(m.lua(`BANCO.contFallback[${LANA}]`), { total: 5, bags: 5 });
  sinErrores(m);
});
