local SNF = SnetForever
local Theme, P, L = SNF.Tema, SNF.Piezas, SNF.L
local LedgerPage = {}
SNF.PrincipalContabilidad = LedgerPage

local pintar = P.interno.pintar
local plana = P.interno.plana
local colorTexto = P.interno.colorTexto
local botonBase = P.interno.botonBase
local proteger = P.proteger
local sinTildes = P.interno.sinTildes

local SIDEBAR_WIDTH = 168
local FILTER_LEFT = SIDEBAR_WIDTH + 16
local ICON_SIZE = 14
local CELL_PAD = 6
local SECONDS_PER_DAY = 86400
local UNKNOWN_ICON = "Interface\\Icons\\INV_Misc_QuestionMark"
local QUALITY_HEX = {[0] = "9d9d9d", "ffffff", "1eff00", "0070dd", "a335ee", "ff8000", "e6cc80", "e6cc80"}

local SECTIONS = {
  {key = "inventario", text = "PRINCIPAL_CONT_NAV_INV", gap = true},
  {key = "ventas", text = "PRINCIPAL_CONT_NAV_SALES", kind = "sale"},
  {key = "reventas", text = "PRINCIPAL_CONT_NAV_RESALE", gap = true},
  {key = "compras", text = "PRINCIPAL_CONT_NAV_BUYS", kind = "purchase", gap = true},
  {key = "caducadas", text = "PRINCIPAL_CONT_NAV_EXPIRED", kind = "expired"},
  {key = "canceladas", text = "PRINCIPAL_CONT_NAV_CANCELLED", kind = "cancelled", gap = true},
  {key = "todos", text = "PRINCIPAL_CONT_NAV_ALL"},
}

local SECTION_BY_KEY = {}
for _, sec in ipairs(SECTIONS) do
  SECTION_BY_KEY[sec.key] = sec
end

local VALUE_SOURCES = {
  {"snfmercado", "snfmercado"},
  {"snfminimo", "snfminimo"},
  {"snfregional()", "snfregional()"},
  {"vendorsell", "vendorsell"},
}

local PERIODS = {
  {"all", "PRINCIPAL_CONT_PERIOD_ALL"},
  {"7d", "PRINCIPAL_CONT_PERIOD_7D"},
  {"30d", "PRINCIPAL_CONT_PERIOD_30D"},
}

local KIND_COLOR = {
  sale = "verde",
  purchase = "acento",
  expired = "naranja",
  cancelled = "apagado",
}

LedgerPage.seccion = "inventario"

local function isVisible()
  local panel = LedgerPage.pagina
  return panel ~= nil and panel:IsVisible() == true
end

local function sameRealm(a, b)
  if type(a) ~= "string" or type(b) ~= "string" then
    return false
  end
  local commerce = rawget(SNF, "Comercio")
  if type(commerce) == "table" and type(commerce.mismoReino) == "function" then
    return commerce.mismoReino(a, b)
  end
  return a == b
end

local function positiveInt(v)
  return type(v) == "number" and v > 0 and v < math.huge and math.floor(v) or 0
end

local function itemVisual(itemID, fallbackName)
  local name, quality, icon
  local api = SNF.API
  if type(itemID) == "number" and itemID > 0 and api then
    local info = api.infoObjeto and api.infoObjeto(itemID)
    if type(info) == "table" then
      name = info.nombre
      quality = info.ca
    end
    if api.iconoObjeto then
      icon = api.iconoObjeto(itemID)
    end
  end
  name = name or fallbackName or (itemID and ("#" .. tostring(itemID)) or "—")
  local hex = QUALITY_HEX[quality or 1] or "ffffff"
  return name, "|cff" .. hex .. name .. "|r", icon or UNKNOWN_ICON, quality
end

local function itemRouteOf(itemID)
  local tree = rawget(SNF, "Arbol")
  if type(itemID) ~= "number" or not tree or type(tree.objeto) ~= "function" then
    return ""
  end
  return tree.objeto("i:" .. tostring(itemID)) or ""
end

local function matchesGroup(filterRoute, itemID)
  if not filterRoute then
    return true
  end
  local route = itemRouteOf(itemID)
  if filterRoute == "" then
    return route == ""
  end
  local sep = SNF.Arbol and SNF.Arbol.SEP or "`"
  return route == filterRoute or string.sub(route, 1, #filterRoute + #sep) == filterRoute .. sep
end

local function matchesKeyword(keyword, name)
  if not keyword or keyword == "" then
    return true
  end
  return string.find(sinTildes(name or ""), keyword, 1, true) ~= nil
end

local function periodCutoff(period)
  if period == "all" or not period then
    return nil
  end
  local now = SNF.API and SNF.API.horaServidor and SNF.API.horaServidor() or 0
  if type(now) ~= "number" or now <= 0 then
    return nil
  end
  local days = period == "7d" and 7 or 30
  return now - days * SECONDS_PER_DAY
end

local function formatTimestamp(ts)
  if type(ts) ~= "number" or ts <= 0 then
    return "—"
  end
  local dateFn = rawget(_G, "date")
  if type(dateFn) == "function" then
    local ok, text = pcall(dateFn, "%Y-%m-%d %H:%M", ts)
    if ok and type(text) == "string" and text ~= "" then
      return text
    end
  end
  local now = SNF.API and SNF.API.horaServidor and SNF.API.horaServidor()
  if type(now) == "number" and now >= ts then
    local diff = math.floor(now - ts)
    if diff < 60 then
      return L.t("COMERCIO_HACE_AHORA")
    elseif diff < 3600 then
      return L.t("COMERCIO_HACE_MIN", math.floor(diff / 60))
    elseif diff < SECONDS_PER_DAY then
      return L.t("COMERCIO_HACE_H", math.floor(diff / 3600))
    end
    return tostring(math.floor(diff / SECONDS_PER_DAY)) .. "d"
  end
  return tostring(math.floor(ts))
end

local function formatProfit(copper)
  if type(copper) ~= "number" then
    return "—"
  end
  local rounded = copper >= 0 and math.floor(copper + 0.5) or -math.floor(-copper + 0.5)
  if rounded > 0 then
    return "|cff" .. Theme.hex("verde") .. "+" .. Theme.dineroPlano(rounded) .. "|r"
  elseif rounded < 0 then
    return "|cff" .. Theme.hex("rojo") .. "-" .. Theme.dineroPlano(-rounded) .. "|r"
  end
  return Theme.dinero(0)
end

local function kindLabel(kind)
  if not kind then
    return "—"
  end
  return L.t("TRADE_LEDGER_" .. string.upper(kind))
end

local function evaluatePrice(source, itemID)
  local formulas = rawget(SNF, "Formulas")
  if type(itemID) ~= "number" or not formulas or type(formulas.valor) ~= "function" then
    return nil
  end
  local ok, val = pcall(formulas.valor, source, itemID)
  if ok and type(val) == "number" and val >= 0 and val < math.huge then
    return val
  end
  return nil
end

local function scanLiveBags()
  local counts = {}
  local inv = rawget(SNF, "InventarioCuenta")
  local api = SNF.API
  if type(inv) ~= "table" or type(inv.bolsas) ~= "function" or not api or type(api.huecosBolsa) ~= "function" then
    return counts, false
  end
  local bags = inv.bolsas("bolsasPropias")
  if type(bags) ~= "table" or #bags == 0 then
    return counts, false
  end
  local readable = false
  for _, bag in ipairs(bags) do
    local slots = api.huecosBolsa(bag)
    if type(slots) == "number" and slots > 0 then
      readable = true
      for slot = 1, math.floor(slots) do
        local info = api.infoContenedor and api.infoContenedor(bag, slot)
        if type(info) == "table" and type(info.id) == "number" and info.id > 0 then
          counts[info.id] = (counts[info.id] or 0) + positiveInt(info.n)
        end
      end
    end
  end
  return counts, readable
end

local function addMapIds(map, set)
  if type(map) ~= "table" then
    return
  end
  for id, qty in pairs(map) do
    if type(id) == "number" and id > 0 and positiveInt(qty) > 0 then
      set[id] = true
    end
  end
end

local function buildInventoryRows(panel, keyword)
  local rows = {}
  local account = rawget(_G, "SnetForeverCuenta")
  local commerce = type(account) == "table" and account.comercio
  local inv = type(commerce) == "table" and commerce.inventario
  local realm = SNF.Comercio and SNF.Comercio.reino and SNF.Comercio.reino()
  local myName = SNF.Personaje and SNF.Personaje.clave and SNF.Personaje.clave()
  local myKey = (myName and realm) and (myName .. "-" .. realm) or nil

  local ids = {}
  local liveBags, hasLiveBags = scanLiveBags()
  addMapIds(liveBags, ids)

  local pj = type(inv) == "table" and type(inv.pj) == "table" and inv.pj or {}
  if realm then
    for key, char in pairs(pj) do
      if type(key) == "string" and type(char) == "table" and sameRealm(char.reino, realm) then
        if key ~= myKey or not hasLiveBags then
          addMapIds(char.bolsas, ids)
        end
        addMapIds(char.banco, ids)
        addMapIds(char.correo, ids)
      end
    end
  end

  local warbank = type(inv) == "table" and type(inv.bancoCuenta) == "table" and inv.bancoCuenta
  local warbankItems = nil
  if warbank and type(warbank.objetos) == "table" and (warbank.reino == nil or not realm or sameRealm(warbank.reino, realm)) then
    warbankItems = warbank.objetos
    addMapIds(warbankItems, ids)
  end

  local owned = rawget(SNF, "MisSubastas")
  if type(owned) == "table" and type(owned.lista) == "function" then
    for _, auction in ipairs(owned.lista()) do
      if type(auction) == "table" and type(auction.item) == "number" and not auction.vendida and not auction.ida then
        ids[auction.item] = true
      end
    end
  end

  local source = panel.valueSourceKey or "snfmercado"
  local totalValue = 0
  for itemID in pairs(ids) do
    local bags, banks, mail, alts, ah = 0, 0, 0, 0, 0
    if hasLiveBags then
      bags = liveBags[itemID] or 0
    elseif myKey and type(pj[myKey]) == "table" then
      bags = positiveInt(pj[myKey].bolsas and pj[myKey].bolsas[itemID])
    end

    if realm then
      for key, char in pairs(pj) do
        if type(key) == "string" and type(char) == "table" and sameRealm(char.reino, realm) then
          if key == myKey then
            if not hasLiveBags and bags == 0 then
              bags = positiveInt(char.bolsas and char.bolsas[itemID])
            end
            banks = banks + positiveInt(char.banco and char.banco[itemID])
            mail = mail + positiveInt(char.correo and char.correo[itemID])
          else
            alts = alts + positiveInt(char.bolsas and char.bolsas[itemID])
              + positiveInt(char.banco and char.banco[itemID])
              + positiveInt(char.correo and char.correo[itemID])
          end
        end
      end
    end

    if warbankItems then
      banks = banks + positiveInt(warbankItems[itemID])
    end

    if type(owned) == "table" and type(owned.publicadas) == "function" then
      ah = positiveInt(owned.publicadas(itemID))
    end

    local total = bags + banks + mail + alts + ah
    if total > 0 and matchesGroup(panel.filterRoute, itemID) then
      local name, colored, icon = itemVisual(itemID)
      if matchesKeyword(keyword, name) then
        local unitPrice = evaluatePrice(source, itemID)
        local value = unitPrice and math.floor(total * unitPrice + 0.5) or nil
        if value then
          totalValue = totalValue + value
        end
        rows[#rows + 1] = {
          clave = itemID,
          item = itemID,
          name = name,
          coloredName = colored,
          icon = icon,
          total = total,
          bags = bags,
          banks = banks,
          mail = mail,
          alts = alts,
          ah = ah,
          unitPrice = unitPrice,
          value = value,
        }
      end
    end
  end
  return rows, totalValue
end

local function buildLedgerRows(panel, sec, keyword)
  local rows = {}
  local cutoff = periodCutoff(panel.periodKey)
  local totalUnits, totalMoney = 0, 0
  for _, row in ipairs(SNF.Contabilidad.lista()) do
    local seen = tonumber(row.seen) or 0
    if (not sec.kind or row.kind == sec.kind)
        and (not cutoff or seen >= cutoff)
        and matchesGroup(panel.filterRoute, row.item)
        and matchesKeyword(keyword, row.name) then
      local qty = math.max(1, positiveInt(row.quantity))
      local name, colored, icon = itemVisual(row.item, row.name)
      local unitPrice = type(row.gross) == "number" and math.floor(row.gross / qty + 0.5) or nil
      local netAmount
      if row.kind == "sale" then
        netAmount = row.net or row.gross
      elseif row.kind == "purchase" then
        netAmount = row.gross
      end
      totalUnits = totalUnits + qty
      if type(netAmount) == "number" then
        totalMoney = totalMoney + netAmount
      end
      rows[#rows + 1] = {
        clave = row.id,
        id = row.id,
        item = row.item,
        kind = row.kind,
        name = name,
        coloredName = colored,
        icon = icon,
        quantity = qty,
        unitPrice = unitPrice,
        gross = row.gross,
        deposit = row.deposit,
        fee = row.fee,
        netAmount = netAmount,
        seen = row.seen,
      }
    end
  end
  return rows, totalUnits, totalMoney
end

local function buildResaleRows(panel, keyword)
  local byKey, order = {}, {}
  local cutoff = periodCutoff(panel.periodKey)
  for _, row in ipairs(SNF.Contabilidad.lista()) do
    local seen = tonumber(row.seen) or 0
    if (row.kind == "sale" or row.kind == "purchase")
        and (not cutoff or seen >= cutoff)
        and matchesGroup(panel.filterRoute, row.item)
        and matchesKeyword(keyword, row.name) then
      local key = type(row.item) == "number" and ("i:" .. tostring(row.item)) or ("n:" .. string.lower(tostring(row.name or "")))
      local bucket = byKey[key]
      if not bucket then
        local name, colored, icon = itemVisual(row.item, row.name)
        bucket = {
          clave = key,
          item = row.item,
          name = name,
          coloredName = colored,
          icon = icon,
          bought = 0,
          boughtTotal = 0,
          sold = 0,
          soldTotal = 0,
        }
        byKey[key] = bucket
        order[#order + 1] = bucket
      end
      local qty = math.max(1, positiveInt(row.quantity))
      local gross = type(row.gross) == "number" and row.gross or 0
      if row.kind == "purchase" then
        bucket.bought = bucket.bought + qty
        bucket.boughtTotal = bucket.boughtTotal + gross
      elseif row.kind == "sale" then
        bucket.sold = bucket.sold + qty
        bucket.soldTotal = bucket.soldTotal + gross
      end
    end
  end

  local totalResold, totalProfitSum = 0, 0
  for _, bucket in ipairs(order) do
    bucket.avgBuy = bucket.bought > 0 and math.floor(bucket.boughtTotal / bucket.bought + 0.5) or nil
    bucket.avgSell = bucket.sold > 0 and math.floor(bucket.soldTotal / bucket.sold + 0.5) or nil
    if bucket.avgBuy and bucket.avgSell then
      bucket.avgProfit = bucket.avgSell - bucket.avgBuy
      local matched = math.min(bucket.bought, bucket.sold)
      bucket.resold = matched
      bucket.totalProfit = matched * bucket.avgProfit
      totalResold = totalResold + matched
      totalProfitSum = totalProfitSum + bucket.totalProfit
    else
      bucket.resold = 0
    end
  end
  return order, totalResold, totalProfitSum
end

local function paintItemCell(cell, row)
  local icon = cell.icono
  if not icon then
    icon = cell:CreateTexture(nil, "OVERLAY")
    icon:SetSize(ICON_SIZE, ICON_SIZE)
    cell.icono = icon
  end
  icon:ClearAllPoints()
  icon:SetPoint("LEFT", cell, "LEFT", CELL_PAD, 0)
  icon:SetTexture(row.icon or UNKNOWN_ICON)
  icon:Show()
  cell.texto:ClearAllPoints()
  cell.texto:SetPoint("LEFT", icon, "RIGHT", 4, 0)
  cell.texto:SetPoint("RIGHT", cell, "RIGHT", -CELL_PAD, 0)
  cell.texto:SetText(row.coloredName or row.name or "—")
end

local function paintMoney(field)
  return function(cell, row)
    local val = row[field]
    cell.texto:SetText(type(val) == "number" and Theme.dinero(val) or "—")
  end
end

local function paintProfit(field)
  return function(cell, row)
    local val = row[field]
    if type(val) ~= "number" then
      cell.texto:SetText("—")
      colorTexto(cell.texto, "apagado")
      return
    end
    cell.texto:SetText(formatProfit(val))
    colorTexto(cell.texto, val > 0 and "verde" or (val < 0 and "rojo" or "texto"))
  end
end

local function paintKind(cell, row)
  cell.texto:SetText(kindLabel(row.kind))
  colorTexto(cell.texto, KIND_COLOR[row.kind] or "texto")
end

local function paintSeen(cell, row)
  cell.texto:SetText(formatTimestamp(row.seen))
  colorTexto(cell.texto, "apagado")
end

local function groupOptions()
  local list = {{"\001", L.t("TRADE_ALL_GROUPS")}, {"", L.t("PRINCIPAL_GRUPOS_BASE")}}
  local tree = rawget(SNF, "Arbol")
  if type(tree) == "table" and type(tree.ordenadas) == "function" then
    local sep = tree.SEP or "`"
    for _, route in ipairs(tree.ordenadas()) do
      list[#list + 1] = {route, string.gsub(route, sep, " › ")}
    end
  end
  return list
end

local function periodOptions()
  local list = {}
  for _, entry in ipairs(PERIODS) do
    list[#list + 1] = {entry[1], L.t(entry[2])}
  end
  return list
end

local function paintSidebar(panel)
  for _, sec in ipairs(SECTIONS) do
    local btn = panel.navButtons[sec.key]
    if btn then
      local active = LedgerPage.seccion == sec.key
      btn.fondo:SetShown(active)
      colorTexto(btn.texto, active and "acento" or (btn.encima and "texto" or "textoPestana"))
    end
  end
end

local function updateFilterBar(panel)
  local isInv = LedgerPage.seccion == "inventario"
  panel.valueLabel:SetShown(isInv)
  panel.valueSource:SetShown(isInv)
  panel.periodFilter:SetShown(not isInv)
  panel.groupFilter.snfOpciones.opciones = groupOptions()
  panel.groupFilter:refrescar()
  panel.valueSource:refrescar()
  panel.periodFilter.snfOpciones.opciones = periodOptions()
  panel.periodFilter:refrescar()
end

local function refresh()
  local panel = LedgerPage.pagina
  if not panel then
    return
  end
  local secKey = LedgerPage.seccion or "inventario"
  local sec = SECTION_BY_KEY[secKey] or SECTIONS[1]
  local keyword = sinTildes(panel.search:GetText() or "")

  paintSidebar(panel)
  updateFilterBar(panel)

  for key, tbl in pairs(panel.tables) do
    tbl:Hide()
  end

  local activeTable, count
  if sec.key == "inventario" then
    local rows, totalValue = buildInventoryRows(panel, keyword)
    panel.totalsData.inventario = {totalValue = totalValue, count = #rows}
    activeTable = panel.tables.inventario
    activeTable:Show()
    activeTable:poner(rows)
    count = #rows
    if count == 0 then
      local hasLedger = #SNF.Contabilidad.lista() > 0
      local hasFilter = keyword ~= "" or panel.filterRoute ~= nil
      panel.texto:SetText((hasLedger or hasFilter) and L.t("PRINCIPAL_CONT_EMPTY_INV") or L.t("TRADE_LEDGER_EMPTY"))
    else
      panel.texto:SetText("")
    end
  elseif sec.key == "reventas" then
    local rows, resold, profit = buildResaleRows(panel, keyword)
    panel.totalsData.reventas = {resold = resold, profit = profit}
    activeTable = panel.tables.reventas
    activeTable:Show()
    activeTable:poner(rows)
    count = #rows
    panel.texto:SetText(count == 0 and L.t("TRADE_LEDGER_EMPTY") or "")
  else
    local rows, totalUnits, totalMoney = buildLedgerRows(panel, sec, keyword)
    panel.totalsData.ledger = {section = sec.key, count = #rows, units = totalUnits, money = totalMoney}
    activeTable = panel.tables.ledger
    activeTable:Show()
    activeTable:poner(rows)
    count = #rows
    panel.texto:SetText(count == 0 and L.t("TRADE_LEDGER_EMPTY") or "")
  end
  panel.list = activeTable
  panel.texto:SetShown(count == 0)
end

function LedgerPage.elegir(seccion)
  if not SECTION_BY_KEY[seccion] then
    return
  end
  LedgerPage.seccion = seccion
  if LedgerPage.pagina then
    refresh()
  end
end

local function updateTableHeaders(tbl, defs)
  if not tbl or not tbl.cabeceras then
    return
  end
  local menuOpts = {}
  for _, def in ipairs(defs) do
    local title = L.t(def.titleKey)
    local cab = tbl.cabeceras[def.clave]
    if cab and cab.texto then
      cab.texto:SetText(title)
    end
    menuOpts[#menuOpts + 1] = {def.clave, title}
  end
  if tbl.menuColumnas and tbl.menuColumnas.snfOpciones then
    tbl.menuColumnas.snfOpciones.opciones = menuOpts
  end
end

local function onLanguage()
  local panel = LedgerPage.pagina
  if not panel then
    return
  end
  for _, sec in ipairs(SECTIONS) do
    local btn = panel.navButtons[sec.key]
    if btn then
      btn.texto:SetText(L.t(sec.text))
    end
  end
  if panel.search and panel.search.marcador then
    panel.search.marcador:SetText(L.t("SUBASTA_MIS_FILTER_KEYWORD"))
  end
  panel.valueLabel:SetText(L.t("PRINCIPAL_CONT_VALUE_SOURCE"))
  updateTableHeaders(panel.tables.inventario, panel.colDefs.inventario)
  updateTableHeaders(panel.tables.ledger, panel.colDefs.ledger)
  updateTableHeaders(panel.tables.reventas, panel.colDefs.reventas)
  refresh()
end

local function makeTable(panel, colDefs, defaultOrder, totalsFn)
  local columns = {}
  for _, def in ipairs(colDefs) do
    local col = {}
    for k, v in pairs(def) do
      col[k] = v
    end
    col.titulo = L.t(def.titleKey)
    columns[#columns + 1] = col
  end
  local tbl = P.tabla(panel, {
    menu = true,
    menuIzquierda = true,
    borde = true,
    elegir = true,
    orden = defaultOrder,
    columnas = columns,
    objeto = function(row)
      return row.enlace, row.item
    end,
    alEntrar = function(row, frame)
      local UI = rawget(SNF, "UIComercio")
      if UI and UI.tooltipObjeto and (row.enlace or row.item) then
        UI.tooltipObjeto(frame, {enlace = row.enlace, item = row.item})
      end
    end,
    alSalir = function(frame)
      local UI = rawget(SNF, "UIComercio")
      if UI and UI.esconderTooltipObjeto then
        UI.esconderTooltipObjeto(frame, true)
      end
    end,
    totales = totalsFn,
  })
  tbl:SetPoint("TOPLEFT", panel, "TOPLEFT", FILTER_LEFT, -50)
  tbl:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -16, 16)
  tbl:Hide()
  return tbl
end

local function createSidebar(panel)
  local sidebar = CreateFrame("Frame", nil, panel)
  sidebar:SetPoint("TOPLEFT", panel, "TOPLEFT", 0, 0)
  sidebar:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 0, 0)
  sidebar:SetWidth(SIDEBAR_WIDTH)
  Theme.panel(sidebar, "lateral")
  panel.sidebar = sidebar
  panel.navButtons = {}

  local y = 14
  for _, sec in ipairs(SECTIONS) do
    local btn = botonBase(sidebar, function()
      LedgerPage.elegir(sec.key)
    end)
    btn:SetHeight(26)
    btn:SetPoint("TOPLEFT", sidebar, "TOPLEFT", 0, -y)
    btn:SetPoint("TOPRIGHT", sidebar, "TOPRIGHT", 0, -y)
    local bg = plana(btn, "BACKGROUND", 1)
    bg:SetAllPoints(btn)
    pintar(bg, "elegida")
    bg:Hide()
    btn.fondo = bg
    local text = Theme.letra(btn:CreateFontString(nil, "OVERLAY"), "texto")
    text:SetPoint("LEFT", btn, "LEFT", 12, 0)
    text:SetPoint("RIGHT", btn, "RIGHT", -8, 0)
    text:SetJustifyH("LEFT")
    text:SetWordWrap(false)
    text:SetText(L.t(sec.text))
    btn.texto = text
    btn:SetScript("OnEnter", proteger(function(self)
      self.encima = true
      paintSidebar(panel)
    end))
    btn:SetScript("OnLeave", proteger(function(self)
      self.encima = false
      paintSidebar(panel)
    end))
    panel.navButtons[sec.key] = btn
    y = y + 26 + (sec.gap and 10 or 0)
  end
end

local function createFilterBar(panel)
  panel.valueSourceKey = "snfmercado"
  panel.periodKey = "all"
  panel.filterRoute = nil

  local search = P.campo(panel, {ancho = 220, lupa = true, placeholder = L.t("SUBASTA_MIS_FILTER_KEYWORD")})
  search:SetPoint("TOPLEFT", panel, "TOPLEFT", FILTER_LEFT, -14)
  P.interno.sinTecladoEnCombate(search)
  search:HookScript("OnTextChanged", proteger(refresh))
  panel.search = search

  local groupFilter = P.desplegable(panel, {
    ancho = 190,
    opciones = groupOptions(),
    get = function() return panel.filterRoute or "\001" end,
    set = function(value)
      panel.filterRoute = value ~= "\001" and value or nil
      refresh()
    end,
  })
  groupFilter:SetPoint("LEFT", search, "RIGHT", 10, 0)
  panel.groupFilter = groupFilter

  local valueLabel = Theme.letra(panel:CreateFontString(nil, "OVERLAY"), "etiqueta")
  colorTexto(valueLabel, "textoPestana")
  valueLabel:SetPoint("LEFT", groupFilter, "RIGHT", 14, 0)
  valueLabel:SetText(L.t("PRINCIPAL_CONT_VALUE_SOURCE"))
  panel.valueLabel = valueLabel

  local valueSource = P.desplegable(panel, {
    ancho = 148,
    opciones = VALUE_SOURCES,
    get = function() return panel.valueSourceKey end,
    set = function(value)
      panel.valueSourceKey = value or "snfmercado"
      refresh()
    end,
  })
  valueSource:SetPoint("LEFT", valueLabel, "RIGHT", 8, 0)
  panel.valueSource = valueSource

  local periodFilter = P.desplegable(panel, {
    ancho = 160,
    opciones = periodOptions(),
    get = function() return panel.periodKey end,
    set = function(value)
      panel.periodKey = value or "all"
      refresh()
    end,
  })
  periodFilter:SetPoint("LEFT", groupFilter, "RIGHT", 10, 0)
  periodFilter:Hide()
  panel.periodFilter = periodFilter
end

local function createTables(panel)
  panel.totalsData = {inventario = {totalValue = 0, count = 0}, ledger = {}, reventas = {resold = 0, profit = 0}}

  local invDefs = {
    {clave = "item", titleKey = "TRADE_ITEM", flex = 3, valor = function(r) return r.name end, pintar = paintItemCell},
    {clave = "total", titleKey = "PRINCIPAL_CONT_COL_TOTAL", ancho = 58, justificado = "RIGHT", valor = function(r) return r.total end},
    {clave = "bags", titleKey = "PRINCIPAL_CONT_COL_BAGS", ancho = 58, justificado = "RIGHT", valor = function(r) return r.bags end},
    {clave = "banks", titleKey = "PRINCIPAL_CONT_COL_BANKS", ancho = 62, justificado = "RIGHT", valor = function(r) return r.banks end},
    {clave = "mail", titleKey = "PRINCIPAL_CONT_COL_MAIL", ancho = 62, justificado = "RIGHT", valor = function(r) return r.mail end},
    {clave = "alts", titleKey = "PRINCIPAL_CONT_COL_ALTS", ancho = 58, justificado = "RIGHT", valor = function(r) return r.alts end},
    {clave = "ah", titleKey = "PRINCIPAL_CONT_COL_AH", ancho = 68, justificado = "RIGHT", valor = function(r) return r.ah end},
    {clave = "value", titleKey = "PRINCIPAL_CONT_COL_VALUE", ancho = 120, justificado = "RIGHT",
      valor = function(r) return r.value end, pintar = paintMoney("value")},
  }

  local ledgerDefs = {
    {clave = "item", titleKey = "TRADE_ITEM", flex = 3, valor = function(r) return r.name end, pintar = paintItemCell},
    {clave = "kind", titleKey = "TRADE_STATE", ancho = 88, valor = function(r) return kindLabel(r.kind) end, pintar = paintKind},
    {clave = "quantity", titleKey = "SUBASTA_RES_COL_CTD", ancho = 54, justificado = "RIGHT", valor = function(r) return r.quantity end},
    {clave = "unit", titleKey = "PRINCIPAL_CONT_COL_UNIT", ancho = 104, justificado = "RIGHT",
      valor = function(r) return r.unitPrice end, pintar = paintMoney("unitPrice")},
    {clave = "deposit", titleKey = "TRADE_LEDGER_DEPOSIT", ancho = 92, justificado = "RIGHT",
      valor = function(r) return r.deposit end, pintar = paintMoney("deposit")},
    {clave = "fee", titleKey = "TRADE_LEDGER_FEES", ancho = 92, justificado = "RIGHT",
      valor = function(r) return r.fee end, pintar = paintMoney("fee")},
    {clave = "net", titleKey = "TRADE_LEDGER_RECEIVED", ancho = 112, justificado = "RIGHT",
      valor = function(r) return r.netAmount end, pintar = paintMoney("netAmount")},
    {clave = "seen", titleKey = "TRADE_LEDGER_SEEN", ancho = 122, justificado = "RIGHT",
      valor = function(r) return r.seen end, pintar = paintSeen},
  }

  local resaleDefs = {
    {clave = "item", titleKey = "TRADE_ITEM", flex = 3, valor = function(r) return r.name end, pintar = paintItemCell},
    {clave = "bought", titleKey = "PRINCIPAL_CONT_COL_BOUGHT", ancho = 76, justificado = "RIGHT", valor = function(r) return r.bought end},
    {clave = "avgBuy", titleKey = "PRINCIPAL_CONT_COL_AVG_BUY", ancho = 104, justificado = "RIGHT",
      valor = function(r) return r.avgBuy end, pintar = paintMoney("avgBuy")},
    {clave = "sold", titleKey = "PRINCIPAL_CONT_COL_SOLD", ancho = 72, justificado = "RIGHT", valor = function(r) return r.sold end},
    {clave = "avgSell", titleKey = "PRINCIPAL_CONT_COL_AVG_SELL", ancho = 104, justificado = "RIGHT",
      valor = function(r) return r.avgSell end, pintar = paintMoney("avgSell")},
    {clave = "avgProfit", titleKey = "PRINCIPAL_CONT_COL_AVG_PROFIT", ancho = 108, justificado = "RIGHT",
      valor = function(r) return r.avgProfit end, pintar = paintProfit("avgProfit")},
    {clave = "totalProfit", titleKey = "PRINCIPAL_CONT_COL_TOTAL_PROFIT", ancho = 118, justificado = "RIGHT",
      valor = function(r) return r.totalProfit end, pintar = paintProfit("totalProfit")},
  }

  panel.colDefs = {inventario = invDefs, ledger = ledgerDefs, reventas = resaleDefs}
  panel.tables = {
    inventario = makeTable(panel, invDefs, {"item", true}, function()
      local d = panel.totalsData.inventario
      return L.t("PRINCIPAL_CONT_TOT_INV", Theme.dinero(d.totalValue or 0), d.count or 0)
    end),
    ledger = makeTable(panel, ledgerDefs, {"seen", false}, function()
      local d = panel.totalsData.ledger
      if d.section == "ventas" then
        return L.t("PRINCIPAL_CONT_TOT_SALES", d.units or 0, Theme.dinero(d.money or 0))
      elseif d.section == "compras" then
        return L.t("PRINCIPAL_CONT_TOT_BUYS", d.units or 0, Theme.dinero(d.money or 0))
      elseif d.section == "caducadas" then
        return L.t("PRINCIPAL_CONT_TOT_EXPIRED", d.count or 0)
      elseif d.section == "canceladas" then
        return L.t("PRINCIPAL_CONT_TOT_CANCELLED", d.count or 0)
      end
      return L.t("PRINCIPAL_CONT_TOT_ALL", d.count or 0)
    end),
    reventas = makeTable(panel, resaleDefs, {"totalProfit", false}, function()
      local d = panel.totalsData.reventas
      return L.t("PRINCIPAL_CONT_TOT_RESALE", d.resold or 0, formatProfit(d.profit or 0))
    end),
  }
  panel.list = panel.tables.inventario
end

local function onCombatStart()
  local panel = LedgerPage.pagina
  if panel and panel.search and panel.search:HasFocus() then
    panel.search:ClearFocus()
  end
end

local function onBagUpdate()
  if not isVisible() then
    return
  end
  local inv = rawget(SNF, "InventarioCuenta")
  if type(inv) == "table" and type(inv.apuntarBolsas) == "function" then
    pcall(inv.apuntarBolsas)
  end
  refresh()
end

local function onLiveRefresh()
  if isVisible() then
    refresh()
  end
end

SNF.Principal.registrar("contabilidad", {
  crear = function(panel)
    LedgerPage.pagina = panel
    createSidebar(panel)
    createFilterBar(panel)
    createTables(panel)
    local empty = Theme.letra(panel:CreateFontString(nil, "OVERLAY"), "texto")
    colorTexto(empty, "apagado")
    empty:SetPoint("CENTER", panel.tables.inventario, "CENTER", 0, 0)
    empty:SetJustifyH("CENTER")
    panel.texto = empty
    refresh()
  end,
  mostrar = function()
    SNF.Eventos.escuchar("BAG_UPDATE_DELAYED", onBagUpdate)
    SNF.Eventos.escuchar("PLAYER_REGEN_DISABLED", onCombatStart)
    refresh()
  end,
  ocultar = function()
    SNF.Eventos.dejar("BAG_UPDATE_DELAYED", onBagUpdate)
    SNF.Eventos.dejar("PLAYER_REGEN_DISABLED", onCombatStart)
    local panel = LedgerPage.pagina
    if panel and panel.search and panel.search:HasFocus() then
      panel.search:ClearFocus()
    end
    local UI = rawget(SNF, "UIComercio")
    if UI and UI.esconderTooltipObjeto then
      UI.esconderTooltipObjeto(nil, true)
    end
  end,
  idioma = onLanguage,
})

SNF.Eventos.escuchar("SNF_TRADE_LEDGER", onLiveRefresh)
SNF.Eventos.escuchar("SNF_COMERCIO_MIS", onLiveRefresh)
