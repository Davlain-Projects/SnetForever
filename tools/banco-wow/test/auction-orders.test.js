import assert from 'node:assert/strict';
import { nuevaMaquina, sinErrores, testConComercio as test } from './ayuda.js';

const fixture = `
  local SNF = SnetForever
  local A = C_AuctionHouse
  local O = SNF.Operaciones
  BANCO.orders = {visible = true, ready = true, queries = 0, posts = 0, cancels = 0}
  local test = BANCO.orders
  for _, event in ipairs({"OWNED_AUCTIONS_UPDATED", "AUCTION_HOUSE_AUCTION_CREATED",
      "AUCTION_CANCELED", "AUCTION_HOUSE_SHOW_ERROR", "AUCTION_HOUSE_POST_ERROR", "AUCTION_MULTISELL_FAILURE"}) do
    BANCO.eventosConocidos[event] = true
  end
  SNF.Comercio.ventanaVisible = function() return test.visible end
  BANCO.jugador.dinero = 1000000
  local key = {itemID = 2589, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0}
  test.owned = {
    {auctionID = 59, itemKey = key, status = 0, quantity = 2, buyoutAmount = 800, timeLeftSeconds = 720},
    {auctionID = 64, itemKey = key, status = 1, quantity = 4, buyoutAmount = 1500, timeLeftSeconds = 300, bidder = "NeverPersistThisBidder"},
  }
  rawset(A, "QueryOwnedAuctions", function() test.queries = test.queries + 1 end)
  rawset(A, "HasFullOwnedAuctionResults", function() return true end)
  rawset(A, "GetNumOwnedAuctions", function() return #test.owned end)
  rawset(A, "GetOwnedAuctionInfo", function(i) return test.owned[i] end)
  rawset(A, "IsThrottledMessageSystemReady", function() return test.ready end)
  rawset(A, "CanCancelAuction", function(i) return i == 59 end)
  rawset(A, "GetCancelCost", function() return 0 end)
  rawset(A, "CancelAuction", function(i) test.cancels = test.cancels + 1; test.cancelID = i end)
  rawset(A, "GetAvailablePostCount", function() return 10 end)
  rawset(A, "CalculateCommodityDeposit", function() return 5 end)
  rawset(A, "PostCommodity", function(location, duration, quantity, price)
    test.posts = test.posts + 1
    test.posted = {quantity, price, duration}
    return false
  end)
  test.recordPost = function(id)
    local quantity, price = test.posted[1], test.posted[2]
    test.owned[#test.owned + 1] = {auctionID = id, itemKey = key, status = 0, quantity = quantity,
      buyoutAmount = quantity * price, timeLeftSeconds = 720}
  end
  assert(O.crear("subasta", "Test"))
  for field, value in pairs({precioMinimo = "100c", precioNormal = "200c", precioMaximo = "300c",
      rebaja = "0c", umbralReponer = "10c", tope = "10", reservaEnBolsas = "5"}) do
    assert(O.poner("subasta", "Test", field, value))
  end
  SNF.AuctionOrders.deBolsas = function()
    return {{id = "2589:0:0:0", item = 2589, key = key, name = "Linen", route = "", operation = "Test",
      commodity = true, count = 10, location = {}}}
  end
  SNF.Busqueda.pedirSubastas = function(_, options) return options.vender == true end
  SNF.Busqueda.subastas = function(_, mode)
    if mode == "vender" then return {}, {completa = true, pendiente = false} end
  end
`;

function scanAll(m, mode) {
  assert.equal(m.lua(`SnetForever.AuctionOrders.escanear("${mode}", function() return true end)`), true);
  m.disparar('OWNED_AUCTIONS_UPDATED');
  for (let tick = 0; tick < 4; tick++) m.avanzar(0.25);
}

test('owned auctions exclude sold entries from the posting cap and cancel only after an explicit click', () => {
  const m = nuevaMaquina();
  try {
    m.lua(fixture);
    m.lua('SnetForever.MisSubastas.pedir(); SnetForever.MisSubastas.pedir()');
    assert.equal(m.lua('BANCO.orders.queries'), 1);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    assert.equal(m.lua('SnetForever.MisSubastas.publicadas(2589)'), 2);
    assert.equal(m.lua('SnetForever.MisSubastas.totales().cobreVendidas'), 1500);
    assert.equal(m.lua('SnetForever.AuctionOrders.elegir(64)'), false);
    assert.equal(m.lua('SnetForever.AuctionOrders.elegir(59)'), true);
    assert.equal(m.lua('BANCO.orders.cancels'), 0);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    m.disparar('AUCTION_CANCELED', 999);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.deepEqual(m.lua('{BANCO.orders.cancels, BANCO.orders.cancelID}'), [1, 59]);
    m.disparar('AUCTION_CANCELED', 59);
    assert.equal(m.lua('SnetForever.MisSubastas.estado()'), 'pidiendo');
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('a low-priced commodity needs two clicks and cannot post with the window hidden', () => {
  const m = nuevaMaquina({ sinApi: ['GetItemInfo'] });
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 500, apilado: 20 });
    m.lua(fixture);
    assert.equal(m.lua('SnetForever.AuctionOrders.escanear("post", function() return true end)'), true);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let i = 0; i < 4; i++) m.avanzar(0.25);
    assert.equal(m.lua('BANCO.orders.posts'), 0);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    assert.equal(m.lua('BANCO.orders.posts'), 0);
    m.avanzar(0.6);
    m.lua('BANCO.orders.visible = false');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    m.lua('BANCO.orders.visible = true');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    assert.deepEqual(m.lua('BANCO.orders.posted'), [5, 200, 2]);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 140);
    assert.equal(m.lua('select(3, SnetForever.AuctionOrders.estado())'), true, 'the event alone is not proof');
    m.lua('BANCO.orders.recordPost(140)');
    m.disparar('OWNED_AUCTIONS_UPDATED');
    m.avanzar(0.05);
    assert.equal(m.lua('select(3, SnetForever.AuctionOrders.estado())'), false);
    assert.equal(m.lua('BANCO.orders.posts'), 1);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('ordered publishing rechecks each displayed partial quantity and owns its acknowledged units', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 50, apilado: 20 });
    m.lua(fixture);
    m.lua(`
      local s = SnetForever
      assert(s.Operaciones.poner("subasta", "Test", "tope", "6"))
      assert(s.Operaciones.poner("subasta", "Test", "reservaEnBolsas", "1"))
      assert(s.Operaciones.duplicar("subasta", "Test", "Second"))
      assert(s.Operaciones.poner("subasta", "Second", "tope", "9"))
      local original = s.AuctionOrders.deBolsas
      s.AuctionOrders.deBolsas = function()
        local bags = original()
        bags[1].others = {"Second"}
        return bags
      end
      BANCO.orders.limit = 4
      rawset(C_AuctionHouse, "GetAvailablePostCount", function() return BANCO.orders.limit end)
      s.MisSubastas.publicadas = function() return 2 end
      assert(s.AuctionOrders.escanear("post", function() return true end))`);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let tick = 0; tick < 4; tick++) m.avanzar(0.25);
    const queue = m.lua('(function() local task = SnetForever.AuctionOrders.estado(); return task.rows end)()');
    assert.deepEqual(queue.map(row => [row.operation, row.remaining]), [['Test', 4], ['Second', 3]]);
    assert.notEqual(queue[0].id, queue[1].id);
    m.lua(`
      local orders = SnetForever.AuctionOrders
      local _, row = orders.estado()
      BANCO.orders.quote = orders.postQuote(row)
      BANCO.orders.limit = 2
      orders.confirmAction(BANCO.orders.quote)`);
    assert.equal(m.lua('BANCO.orders.posts'), 0, 'the old four-unit quote cannot post a changed amount');

    let nextID = 140;
    function postAndAcknowledge(quantity) {
      assert.equal(m.lua(`(function()
        local orders = SnetForever.AuctionOrders
        local _, row = orders.estado()
        local quote = orders.postQuote(row)
        return quote.quantity == ${quantity} and orders.confirmAction(quote)
      end)()`), true);
      assert.equal(m.lua('BANCO.orders.posted[1]'), quantity);
      const id = nextID++;
      m.disparar('AUCTION_HOUSE_AUCTION_CREATED', id);
      m.lua(`BANCO.orders.recordPost(${id})`);
      m.disparar('OWNED_AUCTIONS_UPDATED');
      m.avanzar(0.05);
      assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false, 'a fast second click cannot publish');
      m.avanzar(0.6);
    }
    postAndAcknowledge(2);
    postAndAcknowledge(2);
    // The fake server continues to report two active units. Four more have
    // been acknowledged by the game. A revised cap of seven leaves room for one.
    m.lua('assert(SnetForever.Operaciones.poner("subasta", "Second", "tope", "7"))');
    postAndAcknowledge(1);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('BANCO.orders.posts'), 3);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('rescanning before a bag update preserves the reserve from a confirmed post', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 50, apilado: 20 });
    m.lua(fixture);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    assert.equal(m.lua('BANCO.orders.posted[1]'), 5);
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 140);
    m.lua('BANCO.orders.recordPost(140)');
    m.disparar('OWNED_AUCTIONS_UPDATED');
    m.avanzar(0.6);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('BANCO.orders.posts'), 1);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('the cancel scan keeps one owned auction and the first operation that permits cancellation', () => {
  const m = nuevaMaquina();
  try {
    m.lua(fixture);
    m.lua(`
      local s = SnetForever
      assert(s.Operaciones.duplicar("subasta", "Test", "Cancel"))
      assert(s.Operaciones.duplicar("subasta", "Cancel", "Later"))
      assert(s.Operaciones.poner("subasta", "Test", "cancelarRebajadas", false))
      assert(s.Operaciones.poner("subasta", "Test", "cancelarParaSubir", false))
      assert(s.Operaciones.ponerDeGrupo("", "subasta", {"Test", "Cancel", "Later"}))
      local listing = s.MisSubastas.lista
      s.MisSubastas.lista = function()
        local rows = listing()
        if rows[1] then rows[#rows + 1] = rows[1] end
        return rows
      end
      s.Busqueda.subastas = function()
        return {{precioUnidad = 150, cantidad = 2}}, {completa = true, pendiente = false}
      end
      assert(s.AuctionOrders.escanear("cancel", function() return true end))`);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let tick = 0; tick < 4; tick++) m.avanzar(0.25);
    const decision = m.lua(`(function()
      local task, row = SnetForever.AuctionOrders.estado()
      return {#task.rows, row.auctionID, row.operation, row.draft.motivo, row.draft.masBarata}
    end)()`);
    assert.deepEqual(decision, [1, 59, 'Cancel', 'rebajada', 150]);
    assert.equal(m.lua('BANCO.orders.cancels'), 0);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.disparar('AUCTION_CANCELED', 59);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    m.avanzar(0.6);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.deepEqual(m.lua('{BANCO.orders.cancels, BANCO.orders.cancelID}'), [1, 59]);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('the cancel queue keeps a listing whose reset price would repost it unchanged', () => {
  const m = nuevaMaquina();
  try {
    m.lua(fixture);
    m.lua(`
      local s = SnetForever
      for field, value in pairs({precioMinimo = "400c", precioNormal = "500c", precioMaximo = "600c",
          bajoMinimo = "minimo"}) do
        assert(s.Operaciones.poner("subasta", "Test", field, value))
      end
      assert(s.Operaciones.ponerDeGrupo("", "subasta", {"Test"}))
      s.Busqueda.subastas = function()
        return {{precioUnidad = 350, cantidad = 3}}, {completa = true, pendiente = false}
      end`);
    scanAll(m, 'cancel');
    const decision = m.lua(`(function()
      local task, row = SnetForever.AuctionOrders.estado()
      return {#task.rows, row.auctionID, row.blocked, row.issue, row.draft.masBarata, row.draft.nuevo}
    end)()`);
    assert.deepEqual(decision, [1, 59, true, 'bien', 350, 400]);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('BANCO.orders.cancels'), 0);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('changed posting rules invalidate existing confirmation even under the same operation name', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 500, apilado: 20 });
    m.lua(fixture);
    for (const [field, value] of [['precioMinimo', '125c'], ['pujaPorcentaje', 50], ['duracion', '48']]) {
      scanAll(m, 'post');
      assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true, 'the old quote showed a low-price warning');
      m.avanzar(0.6);
      m.lua(`assert(SnetForever.Operaciones.poner("subasta", "Test", "${field}", ${JSON.stringify(value)}))`);
      assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false, field);
    }
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.avanzar(0.6);
    m.itemInfo(2589, { nombre: 'Linen', precio: 1000, apilado: 20 });
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false, 'vendor warning reference changed');
    assert.equal(m.lua('BANCO.orders.posts'), 0);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('changing an earlier or selected cancellation rule requires a new scan', () => {
  const m = nuevaMaquina();
  try {
    m.lua(fixture);
    m.lua(`
      local s = SnetForever
      assert(s.Operaciones.duplicar("subasta", "Test", "Later"))
      assert(s.Operaciones.poner("subasta", "Test", "cancelarRebajadas", false))
      assert(s.Operaciones.ponerDeGrupo("", "subasta", {"Test", "Later"}))
      s.Busqueda.subastas = function()
        return {{precioUnidad = 150}}, {completa = true, pendiente = false}
      end`);
    scanAll(m, 'cancel');
    assert.equal(m.lua('(select(2, SnetForever.AuctionOrders.estado())).operation'), 'Later');
    m.lua('assert(SnetForever.Operaciones.poner("subasta", "Test", "cancelarRebajadas", true))');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    scanAll(m, 'cancel');
    assert.equal(m.lua('(select(2, SnetForever.AuctionOrders.estado())).operation'), 'Test');
    m.lua('assert(SnetForever.Operaciones.poner("subasta", "Test", "cancelarRebajadas", false))');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('BANCO.orders.cancels'), 0);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('a delayed created event cannot consume a new queue after closing the auction', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 50, apilado: 20 });
    m.lua(fixture);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.lua(`BANCO.orders.visible = false; SnetForever.AuctionOrders.parar(); SnetForever.MisSubastas.parar()`);
    const queries = m.lua('BANCO.orders.queries');
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 140);
    m.avanzar(0.3);
    assert.equal(m.lua('BANCO.orders.queries'), queries, 'no request is sent while closed');
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), true);
    assert.equal(m.lua('#(BANCO.eventos.AUCTION_HOUSE_AUCTION_CREATED or {})'), 0);
    m.lua('BANCO.orders.visible = true');
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false, 'no post while the previous outcome is unknown');
    // Reopening after the event was lost can still reconcile one exact newly owned listing.
    m.lua('BANCO.orders.recordPost(140)');
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), false);
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false, 'the previous post consumed the units above the reserve');
    m.lua('assert(SnetForever.Operaciones.poner("subasta", "Test", "reservaEnBolsas", "0"))');
    scanAll(m, 'post');
    const remaining = m.lua('(select(2, SnetForever.AuctionOrders.estado())).remaining');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 140);
    m.avanzar(0.05);
    assert.equal(m.lua('select(3, SnetForever.AuctionOrders.estado())'), true, 'a repeated old ID is ignored');
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 141);
    m.lua('BANCO.orders.recordPost(141); BANCO.orders.owned[#BANCO.orders.owned].buyoutAmount = 17');
    m.disparar('OWNED_AUCTIONS_UPDATED');
    m.avanzar(0.05);
    assert.equal(m.lua('(select(2, SnetForever.AuctionOrders.estado())).remaining'), remaining, 'wrong proceeds cannot settle the new post');
    m.disparar('AUCTION_HOUSE_AUCTION_CREATED', 142);
    m.lua('BANCO.orders.recordPost(142)');
    m.disparar('OWNED_AUCTIONS_UPDATED');
    m.avanzar(0.05);
    assert.equal(m.lua('select(3, SnetForever.AuctionOrders.estado())'), false, 'exactly matching owned entry settles the post');
    assert.equal(m.lua('BANCO.orders.posts'), 2);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('a local rejection can retry after a new scan but a timed-out post keeps a reconciliation barrier', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 50, apilado: 20 });
    m.lua(fixture);
    m.lua(`local send = C_AuctionHouse.PostCommodity
      rawset(C_AuctionHouse, "PostCommodity", function()
        rawset(C_AuctionHouse, "PostCommodity", send)
        error("rejected locally")
      end)`);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), false);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.disparar('AUCTION_HOUSE_POST_ERROR');
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), false, 'a known server rejection is retryable');
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), true);
    m.avanzar(15.5);
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), true);
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    m.lua('BANCO.orders.recordPost(140); BANCO.orders.recordPost(141)');
    scanAll(m, 'post');
    assert.equal(m.lua('SnetForever.AuctionOrders.postUnverified()'), true, 'two possible owned matches remain ambiguous');
    assert.equal(m.lua('SnetForever.AuctionOrders.confirmAction()'), false);
    assert.equal(m.lua('BANCO.orders.posts'), 2);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('the selling tab prepares bag items and posts only from the visible action button', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', precio: 50, apilado: 20 });
    m.lua(fixture);
    m.disparar('AUCTION_HOUSE_SHOW');
    m.avanzar(0.5);
    m.lua(`SnetForever.SubastaVentana.elegir("subasta")
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      panel.bags:marcarTodo(true)
      panel.postBags:Click("LeftButton")`);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let i = 0; i < 5; i++) m.avanzar(0.3);
    assert.equal(m.lua('BANCO.orders.posts'), 0);
    const action = 'SnetForever.SubastaVentana.marcos.paginas.subasta.action';
    assert.equal(m.lua(`${action}.snfApagado`), true);
    m.lua('BANCO.orders.ready = false; SnetForever.Escaneo.parar(); SnetForever.emitir("SNF_COMERCIO_ESCANEO")');
    assert.equal(m.lua(`${action}.snfApagado`), true);
    m.lua(`local rows = SnetForever.SubastaVentana.marcos.paginas.subasta.queue
      local setRows = rows.poner
      BANCO.orders.queuePaints = 0
      rows.poner = function(self, ...)
        BANCO.orders.queuePaints = BANCO.orders.queuePaints + 1
        return setRows(self, ...)
      end
      BANCO.orders.ready = true`);
    m.disparar('AUCTION_HOUSE_THROTTLED_SYSTEM_READY');
    assert.equal(m.lua(`${action}.snfApagado`), false);
    assert.equal(m.lua('BANCO.orders.posts'), 0, 'readiness alone does not post');
    assert.equal(m.lua('BANCO.orders.queuePaints'), 0, 'readiness keeps the rendered queue');
    m.lua(`${action}:Click("LeftButton")`);
    const state = m.lua(`(function()
      local S = SnetForever
      local task, row, waiting = S.AuctionOrders.estado()
      return {visible = ${action}:IsVisible(), search = S.Busqueda.ocupada(),
        scan = S.Escaneo.enCamino(), owned = S.MisSubastas.estado(), issue = row and row.issue,
        waiting = waiting, low = row and row.draft.confirmar ~= nil, time = GetTime(), gold = GetMoney()}
    end)()`);
    assert.deepEqual(m.lua('BANCO.orders.posted'), [5, 200, 2], JSON.stringify(state));
    m.disparar('AUCTION_HOUSE_CLOSED');
    assert.equal(m.lua('#(BANCO.eventos.AUCTION_HOUSE_THROTTLED_SYSTEM_READY or {})'), 0,
      'closing the auction releases the readiness listener');
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('invoice history deduplicates reopened mail and omits the counterparty', () => {
  const m = nuevaMaquina({ jugador: { nombre: 'Owner', reino: 'Normal', faccion: 'Horde' } });
  try {
    m.lua(`
      rawset(_G, "GetInboxNumItems", function() return 2 end)
      rawset(_G, "GetInboxHeaderInfo", function() return nil, nil, nil, "Sold", 892, 0, 29 end)
      rawset(_G, "GetInboxInvoiceInfo", function()
        return "seller", "Wool Cloth", "NeverPersistThisBuyer", 930, 930, 8, 46, 0, 0, 0, 5
      end)
    `);
    m.disparar('MAIL_SHOW');
    m.disparar('MAIL_INBOX_UPDATE');
    m.disparar('MAIL_CLOSED');
    m.disparar('MAIL_SHOW');
    assert.equal(m.lua('#SnetForever.Contabilidad.lista()'), 2);
    const totals = m.lua('SnetForever.Contabilidad.totales()');
    assert.deepEqual([totals.sold, totals.gross, totals.deposits, totals.fees, totals.received], [10, 1860, 16, 92, 1784]);
    assert.doesNotMatch(JSON.stringify(m.lua('SnetForeverCuenta.comercio.ledger')), /NeverPersistThisBuyer/);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('Vender.decidir attaches prices, competitor, duration and hours on both post and skip drafts', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', calidad: 1, precio: 50, apilado: 20 });
    m.lua(fixture);
    const results = m.lua(`(function()
      local V, O = SnetForever.Vender, SnetForever.Operaciones
      assert(O.poner("subasta", "Test", "rebaja", "5c"))
      assert(O.poner("subasta", "Test", "duracion", "48"))
      local good = V.decidir(2589, "Test", {{precioUnidad = 180, cantidad = 3}}, 10, 0, true)
      local low = V.decidir(2589, "Test", {{precioUnidad = 90, cantidad = 2}}, 10, 0, true)
      local high = V.decidir(2589, "Test", {{precioUnidad = 400, cantidad = 1}}, 10, 0, true)
      assert(O.poner("subasta", "Test", "sobreMaximo", "noPublicar"))
      local highSkip = V.decidir(2589, "Test", {{precioUnidad = 400, cantidad = 1}}, 10, 0, true)
      local few = V.decidir(2589, "Test", {}, 3, 0, true)
      local cap = V.decidir(2589, "Test", {}, 10, 10, true)
      return {
        good = {ok = good.publicar, min = good.precios.minimo, norm = good.precios.normal, max = good.precios.maximo,
          reb = good.precios.rebaja, comp = good.competidorMin, own = good.esMiaMasBarata, h = good.horas, d = good.duracion},
        low = {ok = low.publicar, motivo = low.motivo, min = low.precios.minimo, comp = low.competidorMin, h = low.horas, d = low.duracion},
        high = {ok = high.publicar, comp = high.competidorMin},
        highSkip = {ok = highSkip.publicar, motivo = highSkip.motivo, max = highSkip.precios.maximo, comp = highSkip.competidorMin, h = highSkip.horas},
        few = {ok = few.publicar, motivo = few.motivo, min = few.precios.minimo, h = few.horas, d = few.duracion},
        cap = {ok = cap.publicar, motivo = cap.motivo, norm = cap.precios.normal, h = cap.horas},
      }
    end)()`);
    assert.deepEqual(results.good, { ok: true, min: 100, norm: 200, max: 300, reb: 5, comp: 180, own: false, h: 24, d: 3 });
    assert.deepEqual(results.low, { ok: false, motivo: 'bajo_minimo', min: 100, comp: 90, h: 24, d: 3 });
    assert.deepEqual(results.high, { ok: true, comp: 400 });
    assert.deepEqual(results.highSkip, { ok: false, motivo: 'sobre_maximo', max: 300, comp: 400, h: 24 });
    assert.deepEqual(results.few, { ok: false, motivo: 'pocas', min: 100, h: 24, d: 3 });
    assert.deepEqual(results.cap, { ok: false, motivo: 'tope', norm: 200, h: 24 });
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('Orders supports market tier aggregation, pause/resume during scan, and row selection', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', calidad: 2, precio: 50, apilado: 20, icono: 132889 });
    m.itemInfo(2592, { nombre: 'Wool', calidad: 1, precio: 50, apilado: 20, icono: 132911 });
    m.lua(fixture);
    m.lua(`
      local SNF = SnetForever
      local k1 = {itemID = 2589, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0}
      local k2 = {itemID = 2592, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0}
      SNF.AuctionOrders.deBolsas = function()
        return {
          {id = "2589:0:0:0", item = 2589, key = k1, name = "Linen", calidad = 2, icono = 132889,
            route = "Telas", operation = "Test", commodity = true, count = 10, location = {}},
          {id = "2592:0:0:0", item = 2592, key = k2, name = "Wool", calidad = 1, icono = 132911,
            route = "Telas", operation = "Test", commodity = true, count = 10, location = {}},
        }
      end
      SNF.Busqueda.subastas = function(key, mode)
        if mode == "vender" and key.itemID == 2589 then
          return {
            {precioUnidad = 250, cantidad = 4},
            {precioUnidad = 180, cantidad = 3, mia = true, propias = 3},
            {precioUnidad = 180, cantidad = 5},
          }, {completa = true, pendiente = false}
        end
        if mode == "vender" then
          return {{precioUnidad = 210, iguales = 7}}, {completa = true, pendiente = false}
        end
      end
      assert(SNF.AuctionOrders.escanear("post", function() return true end))
    `);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    assert.equal(m.lua('SnetForever.AuctionOrders.pausar(true)'), true);
    assert.equal(m.lua('SnetForever.AuctionOrders.pausado()'), true);
    for (let i = 0; i < 4; i++) m.avanzar(0.25);
    assert.equal(m.lua('(SnetForever.AuctionOrders.estado()).scanned'), 0, 'paused scan does not advance');
    assert.equal(m.lua('SnetForever.AuctionOrders.pausar(false)'), true);
    assert.equal(m.lua('SnetForever.AuctionOrders.pausado()'), false);
    for (let i = 0; i < 6; i++) m.avanzar(0.25);
    const scan = m.lua(`(function()
      local task, cur = SnetForever.AuctionOrders.estado()
      local r1, r2 = task.rows[1], task.rows[2]
      return {phase = task.phase, count = #task.rows, cur = cur.id, r1 = {id = r1.id, cal = r1.calidad, ic = r1.icono,
        route = r1.route, market = r1.market}, r2 = {id = r2.id, market = r2.market}}
    end)()`);
    assert.equal(scan.phase, 'ready');
    assert.equal(scan.count, 2);
    assert.equal(scan.cur, '2589:0:0:0:1');
    assert.equal(scan.r1.cal, 2);
    assert.equal(scan.r1.ic, 132889);
    assert.equal(scan.r1.route, 'Telas');
    assert.deepEqual(scan.r1.market, [
      { precioUnidad: 180, cantidad: 8, mia: true, propias: 3 },
      { precioUnidad: 250, cantidad: 4, mia: false, propias: 0 },
    ]);
    assert.deepEqual(scan.r2.market, [{ precioUnidad: 210, cantidad: 7, mia: false, propias: 0 }]);
    assert.equal(m.lua('SnetForever.AuctionOrders.seleccionar("2592:0:0:0:1")'), true);
    assert.equal(m.lua('(select(2, SnetForever.AuctionOrders.estado())).id'), '2592:0:0:0:1');
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('Subasta idle view uses group tree with parent toggle, presets, and fits all buttons at 830x500 in es and en', () => {
  for (const idioma of ['es', 'en']) {
    const m = nuevaMaquina();
    try {
      m.itemInfo(2589, { nombre: 'Linen', calidad: 2, precio: 50, apilado: 20, icono: 132889 });
      m.lua(`
        SnetForever.Guardado.preparar()
        SnetForeverCuenta.comercio.ventanaSubasta = {x = 50, y = 50, ancho = 830, alto = 500}
        SnetForever.Ajustes.set("idioma", "${idioma}")
        local p = assert(SnetForever.Arbol.crear("", "Telas"))
        assert(SnetForever.Arbol.crear(p, "Lino"))
      `);
      m.lua(fixture);
      m.disparar('AUCTION_HOUSE_SHOW');
      m.avanzar(0.1);
      m.avanzar(0.1);
      m.lua('SnetForever.SubastaVentana.elegir("subasta")');
      const state = m.lua(`(function()
        local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
        local function fits(b)
          return b.texto:GetUnboundedStringWidth() + b.espacioFijo <= b:GetWidth() + 0.5
        end
        return {
          idle = panel.vistaInicio:IsShown(),
          post = panel.vistaPost:IsShown(),
          cancel = panel.vistaCancel:IsShown(),
          postDisabled = panel.postScan.snfApagado,
          cancelDisabled = panel.cancelScan.snfApagado,
          bagsDisabled = panel.postBags.snfApagado,
          fitPost = fits(panel.postScan),
          fitCancel = fits(panel.cancelScan),
          fitBags = fits(panel.postBags),
          noOnUpdate = panel:GetScript("OnUpdate") == nil and panel.vistaInicio:GetScript("OnUpdate") == nil,
        }
      end)()`);
      assert.deepEqual(state, {
        idle: true, post: false, cancel: false,
        postDisabled: true, cancelDisabled: true, bagsDisabled: true,
        fitPost: true, fitCancel: true, fitBags: true, noOnUpdate: true,
      }, idioma);

      // Clicking a parent group selects it + all descendants in SnetForeverCuenta.comercio.gruposSubasta.
      const afterToggle = m.lua(`(function()
        local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
        panel.groupTree.filas[2]:GetScript("OnClick")(panel.groupTree.filas[2])
        local saved = SnetForeverCuenta.comercio.gruposSubasta
        return {
          telas = saved["Telas"] == true,
          lino = saved["Telas\`Lino"] == true,
          postEnabled = not panel.postScan.snfApagado,
          cancelEnabled = not panel.cancelScan.snfApagado,
        }
      end)()`);
      assert.deepEqual(afterToggle, { telas: true, lino: true, postEnabled: true, cancelEnabled: true }, idioma);

      // Mark All / Clear All links toggle bag selection & postBags button state.
      const bagsLinks = m.lua(`(function()
        local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
        panel.markAllBags:Click("LeftButton")
        local afterMark = not panel.postBags.snfApagado
        panel.clearAllBags:Click("LeftButton")
        local afterClear = panel.postBags.snfApagado
        return {afterMark, afterClear}
      end)()`);
      assert.deepEqual(bagsLinks, [true, true], idioma);
      sinErrores(m);
    } finally {
      m.cerrar();
    }
  }
});

test('Subasta Post Scan View shows inspector verdict, market ladder dividers and player post, and exits cleanly', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', calidad: 2, precio: 50, apilado: 20, icono: 132889 });
    m.itemInfo(2592, { nombre: 'Wool', calidad: 1, precio: 50, apilado: 20, icono: 132911 });
    m.lua(fixture);
    m.lua(`
      local SNF = SnetForever
      assert(SNF.Operaciones.poner("subasta", "Test", "rebaja", "5c"))
      local k1 = {itemID = 2589, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0}
      local k2 = {itemID = 2592, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0}
      SNF.AuctionOrders.deBolsas = function()
        return {
          {id = "2589:0:0:0", item = 2589, key = k1, name = "Linen", calidad = 2, icono = 132889,
            route = "", operation = "Test", commodity = true, count = 10, location = {}},
          {id = "2592:0:0:0", item = 2592, key = k2, name = "Wool", calidad = 1, icono = 132911,
            route = "", operation = "Test", commodity = true, count = 10, location = {}},
        }
      end
      SNF.Busqueda.subastas = function(key, mode)
        if mode == "vender" and key.itemID == 2589 then
          return {{precioUnidad = 180, cantidad = 6}, {precioUnidad = 250, cantidad = 3, mia = true, propias = 3}},
            {completa = true, pendiente = false}
        end
        if mode == "vender" then
          return {{precioUnidad = 80, cantidad = 4}}, {completa = true, pendiente = false}
        end
      end
    `);
    m.disparar('AUCTION_HOUSE_SHOW');
    m.avanzar(0.1);
    m.lua(`
      SnetForever.Escaneo.parar()
      SnetForever.emitir("SNF_COMERCIO_ESCANEO")
      SnetForever.SubastaVentana.elegir("subasta")
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      panel.bags:marcarTodo(true)
      panel.postBags:Click("LeftButton")
    `);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let i = 0; i < 6; i++) m.avanzar(0.25);

    const postView = m.lua(`(function()
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      local ladder = {}
      for i = 1, panel.ladder:cuantas() do
        local f = panel.ladder:fila(i)
        ladder[#ladder + 1] = {clave = f.clave, seccion = f.seccion == true, label = f.label, qty = f.qty}
      end
      return {
        idle = panel.vistaInicio:IsShown(),
        post = panel.vistaPost:IsShown(),
        summary = panel.postSummary:GetText(),
        queueCount = panel.queue:cuantas(),
        verdict = panel.inspectVerdict:GetText(),
        op = panel.inspectOpVal:GetText(),
        ladder = ladder,
        actionVisible = panel.action:IsShown(),
        actionDisabled = panel.action.snfApagado,
      }
    end)()`);
    assert.equal(postView.idle, false);
    assert.equal(postView.post, true);
    assert.equal(postView.queueCount, 2);
    assert.equal(postView.op, 'Test');
    assert.match(postView.summary, /1.*1/);
    assert.match(postView.verdict, /Bueno para vender/);
    assert.deepEqual(postView.ladder.map(r => r.clave), ['div:min', 'your_post', 'mkt:1', 'div:normal', 'mkt:2', 'div:max']);
    assert.equal(postView.ladder[0].seccion, true);
    assert.equal(postView.ladder[1].qty, 5);
    assert.equal(postView.actionVisible, true);
    assert.equal(postView.actionDisabled, false);

    // Clicking the blocked second row inspects its "below minimum" verdict in the right panel.
    const secondRow = m.lua(`(function()
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      panel.queue:pulsarFila(panel.queue.filas[2])
      return {title = panel.inspectTitle:GetText(), verdict = panel.inspectVerdict:GetText()}
    end)()`);
    assert.match(secondRow.title, /Wool/);
    assert.match(secondRow.verdict, /No conviene vender/);

    // Exiting scan returns cleanly to Idle View.
    m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.postExit:Click("LeftButton")');
    assert.equal(m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.vistaInicio:IsShown()'), true);
    assert.equal(m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.vistaPost:IsShown()'), false);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('Subasta Cancel Scan View shows log/all tabs, undercut info, and exits cleanly', () => {
  const m = nuevaMaquina();
  try {
    m.itemInfo(2589, { nombre: 'Linen', calidad: 1, precio: 50, apilado: 20, icono: 132889 });
    m.lua(fixture);
    m.lua(`
      local SNF = SnetForever
      local g = assert(SNF.Arbol.crear("", "Telas"))
      assert(SNF.Arbol.poner("i:2589", g))
      assert(SNF.Operaciones.ponerDeGrupo(g, "subasta", {"Test"}))
      SNF.Busqueda.subastas = function(_, mode)
        if mode == "vender" then
          return {{precioUnidad = 150, cantidad = 2}}, {completa = true, pendiente = false}
        end
      end
    `);
    m.disparar('AUCTION_HOUSE_SHOW');
    m.avanzar(0.1);
    m.lua(`
      SnetForever.Escaneo.parar()
      SnetForever.emitir("SNF_COMERCIO_ESCANEO")
      SnetForever.SubastaVentana.elegir("subasta")
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      panel.groupTree.filas[2]:GetScript("OnClick")(panel.groupTree.filas[2])
      panel.cancelScan:Click("LeftButton")
    `);
    m.disparar('OWNED_AUCTIONS_UPDATED');
    for (let i = 0; i < 6; i++) m.avanzar(0.25);

    const view = m.lua(`(function()
      local panel = SnetForever.SubastaVentana.marcos.paginas.subasta
      local r = panel.cancelTable:fila(1)
      return {
        cancelShown = panel.vistaCancel:IsShown(),
        summary = panel.cancelSummary:GetText(),
        rows = panel.cancelTable:cuantas(),
        op = r and r.operation,
        cheapest = r and r.masBarata,
        info = r and r.infoText,
        actionDisabled = panel.action.snfApagado,
      }
    end)()`);
    assert.equal(view.cancelShown, true);
    assert.equal(view.rows, 1);
    assert.equal(view.op, 'Test');
    assert.equal(view.cheapest, 150);
    assert.match(view.info, /Rebajada/);
    assert.equal(view.actionDisabled, false);

    // Switching to "All Auctions" tab keeps owned auctions listed; exit returns to Idle View.
    m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.cancelTabs.pestanas[2]:Click("LeftButton")');
    assert.equal(m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.cancelTable:cuantas()'), 1);
    m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.cancelExit:Click("LeftButton")');
    assert.equal(m.lua('SnetForever.SubastaVentana.marcos.paginas.subasta.vistaInicio:IsShown()'), true);
    sinErrores(m);
  } finally {
    m.cerrar();
  }
});

test('Mis Subastas supports filters, Clear Filters, icons, and totals bar fit at 830px in es and en', () => {
  for (const idioma of ['es', 'en']) {
    const m = nuevaMaquina();
    try {
      m.itemInfo(2589, { nombre: 'Linen Cloth', calidad: 2, precio: 50, apilado: 20, icono: 132889 });
      m.lua(`
        BANCO.iconosItem[2589] = 132889
        SnetForever.Guardado.preparar()
        SnetForeverCuenta.comercio.ventanaSubasta = {x = 50, y = 50, ancho = 830, alto = 500}
        SnetForever.Ajustes.set("idioma", "${idioma}")
        local g = assert(SnetForever.Arbol.crear("", "Telas"))
        assert(SnetForever.Arbol.poner("i:2589", g))
      `);
      m.lua(fixture);
      m.disparar('AUCTION_HOUSE_SHOW');
      m.avanzar(0.1);
      m.avanzar(0.1);
      m.lua('SnetForever.SubastaVentana.elegir("misSubastas")');
      m.disparar('OWNED_AUCTIONS_UPDATED');
      m.avanzar(0.05);

      const initial = m.lua(`(function()
        local panel = SnetForever.SubastaVentana.marcos.paginas.misSubastas
        local r1 = panel.list:fila(1)
        return {
          count = panel.list:cuantas(),
          icon = r1 and r1.icono,
          totals = panel.totals:GetText(),
          totalsW = panel.totals:GetUnboundedStringWidth(),
          pageW = panel:GetWidth(),
          status = panel.status:GetText(),
        }
      end)()`);
      assert.equal(initial.count, 2, idioma);
      assert.equal(initial.icon, 132889, idioma);
      assert.ok(initial.totalsW <= initial.pageW * 0.85, `${idioma}: ${initial.totalsW} <= ${initial.pageW * 0.85}`);
      assert.match(initial.totals, /1.*1/, idioma);

      // Filter to sold only, then reset via Clear Filters link.
      const filtered = m.lua(`(function()
        local panel = SnetForever.SubastaVentana.marcos.paginas.misSubastas
        panel.soldCheck:Click("LeftButton")
        local soldCount = panel.list:cuantas()
        panel.search:SetText("zzz-none")
        local noneCount = panel.list:cuantas()
        panel.clearFilters:Click("LeftButton")
        local resetCount = panel.list:cuantas()
        return {soldCount, noneCount, resetCount, panel.soldOnly == true, panel.search:GetText()}
      end)()`);
      assert.deepEqual(filtered, [1, 0, 2, false, ''], idioma);
      sinErrores(m);
    } finally {
      m.cerrar();
    }
  }
});
