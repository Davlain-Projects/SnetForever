local SNF = SnetForever
local Theme, P, L = SNF.Tema, SNF.Piezas, SNF.L
local Dashboard = {}
SNF.PrincipalDashboard = Dashboard

local pintar = P.interno.pintar
local plana = P.interno.plana
local colorTexto = P.interno.colorTexto
local botonBase = P.interno.botonBase
local proteger = P.proteger

local LEFT_WIDTH = 272
local RIGHT_LEFT = LEFT_WIDTH + 16
local MARGIN = 16
local ACTIVITY_MAX = 12
local ACTIVITY_ROW_HEIGHT = 44
local ICON_SIZE = 14
local SECONDS_PER_DAY = 86400
local UNKNOWN_ICON = "Interface\\Icons\\INV_Misc_QuestionMark"
local QUALITY_HEX = {[0] = "9d9d9d", "ffffff", "1eff00", "0070dd", "a335ee", "ff8000", "e6cc80", "e6cc80"}

local RANGES = {
  {key = "1d", text = "PRINCIPAL_DASH_RANGE_1D", days = 1},
  {key = "7d", text = "PRINCIPAL_DASH_RANGE_7D", days = 7},
  {key = "30d", text = "PRINCIPAL_DASH_RANGE_30D", days = 30},
  {key = "all", text = "PRINCIPAL_DASH_RANGE_ALL", days = nil},
}

local RANGE_BY_KEY = {}
for _, r in ipairs(RANGES) do
  RANGE_BY_KEY[r.key] = r
end

local KPI_KEYS = {
  "PRINCIPAL_DASH_KPI_GOLD",
  "PRINCIPAL_DASH_KPI_INV",
  "PRINCIPAL_DASH_KPI_AVG_SALES",
  "PRINCIPAL_DASH_KPI_NET",
  "PRINCIPAL_DASH_KPI_TOP_BUY",
  "PRINCIPAL_DASH_KPI_TOP_SALE",
}

local KIND_COLOR = {
  sale = "verde",
  purchase = "acento",
  expired = "naranja",
  cancelled = "apagado",
}

Dashboard.periodo = "all"

local function isVisible()
  local panel = Dashboard.pagina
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
  return name, "|cff" .. hex .. name .. "|r", icon or UNKNOWN_ICON
end

local function formatSignedMoney(copper)
  local n = tonumber(copper) or 0
  local rounded = n >= 0 and math.floor(n + 0.5) or -math.floor(-n + 0.5)
  if rounded > 0 then
    return "|cff" .. Theme.hex("verde") .. "+" .. Theme.dineroPlano(rounded) .. "|r", "verde"
  elseif rounded < 0 then
    return "|cff" .. Theme.hex("rojo") .. "-" .. Theme.dineroPlano(-rounded) .. "|r", "rojo"
  end
  return Theme.dinero(0), "texto"
end

local function kindLabel(kind)
  if not kind then
    return "—"
  end
  return L.t("TRADE_LEDGER_" .. string.upper(kind))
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

local function inventoryValue()
  local formulas = rawget(SNF, "Formulas")
  if type(formulas) ~= "table" or type(formulas.valor) ~= "function" then
    return 0
  end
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

  local total = 0
  for itemID in pairs(ids) do
    local qty = hasLiveBags and (liveBags[itemID] or 0) or 0
    if realm then
      for key, char in pairs(pj) do
        if type(key) == "string" and type(char) == "table" and sameRealm(char.reino, realm) then
          if key == myKey then
            if not hasLiveBags then
              qty = qty + positiveInt(char.bolsas and char.bolsas[itemID])
            end
            qty = qty + positiveInt(char.banco and char.banco[itemID]) + positiveInt(char.correo and char.correo[itemID])
          else
            qty = qty + positiveInt(char.bolsas and char.bolsas[itemID])
              + positiveInt(char.banco and char.banco[itemID])
              + positiveInt(char.correo and char.correo[itemID])
          end
        end
      end
    end
    if warbankItems then
      qty = qty + positiveInt(warbankItems[itemID])
    end
    if type(owned) == "table" and type(owned.publicadas) == "function" then
      qty = qty + positiveInt(owned.publicadas(itemID))
    end
    if qty > 0 then
      local ok, price = pcall(formulas.valor, "snfmercado", itemID)
      if ok and type(price) == "number" and price > 0 and price < math.huge then
        total = total + math.floor(qty * price + 0.5)
      end
    end
  end
  return total
end

local function computePeriodStats(allRows, periodKey)
  local range = RANGE_BY_KEY[periodKey] or RANGE_BY_KEY.all
  local now = SNF.API and SNF.API.horaServidor and SNF.API.horaServidor() or 0
  local cutoff = (range.days and now > 0) and (now - range.days * SECONDS_PER_DAY) or nil

  local stats = {
    income = 0,
    expenses = 0,
    fees = 0,
    deposits = 0,
    topSale = 0,
    topSaleName = nil,
    topBuy = 0,
    topBuyName = nil,
    bestItem = nil,
    bestItemTotal = 0,
    minSeen = nil,
    maxSeen = nil,
    count = 0,
  }
  local salesByItem = {}

  for _, row in ipairs(allRows) do
    local seen = tonumber(row.seen) or 0
    if not cutoff or seen >= cutoff then
      stats.count = stats.count + 1
      if seen > 0 then
        stats.minSeen = stats.minSeen and math.min(stats.minSeen, seen) or seen
        stats.maxSeen = stats.maxSeen and math.max(stats.maxSeen, seen) or seen
      end
      if row.kind == "sale" then
        local earned = tonumber(row.net) or tonumber(row.gross) or 0
        stats.income = stats.income + earned
        stats.fees = stats.fees + (tonumber(row.fee) or 0)
        stats.deposits = stats.deposits + (tonumber(row.deposit) or 0)
        if earned > stats.topSale then
          stats.topSale = earned
          local _, colored = itemVisual(row.item, row.name)
          stats.topSaleName = colored
        end
        local itemKey = row.item or row.name or ""
        local entry = salesByItem[itemKey]
        if not entry then
          local _, colored = itemVisual(row.item, row.name)
          entry = {total = 0, label = colored}
          salesByItem[itemKey] = entry
        end
        entry.total = entry.total + earned
        if entry.total > stats.bestItemTotal then
          stats.bestItemTotal = entry.total
          stats.bestItem = entry.label
        end
      elseif row.kind == "purchase" then
        local spent = tonumber(row.gross) or 0
        stats.expenses = stats.expenses + spent
        if spent > stats.topBuy then
          stats.topBuy = spent
          local _, colored = itemVisual(row.item, row.name)
          stats.topBuyName = colored
        end
      end
    end
  end

  local days
  if range.days then
    days = range.days
  elseif stats.minSeen then
    local endTime = (now and now > stats.maxSeen) and now or stats.maxSeen
    days = math.max(1, math.ceil((endTime - stats.minSeen) / SECONDS_PER_DAY))
  else
    days = 1
  end
  stats.days = days
  stats.net = stats.income - stats.expenses
  stats.avgDailySales = math.floor(stats.income / days + 0.5)
  stats.avgDailyExpenses = math.floor(stats.expenses / days + 0.5)
  local rawDailyProfit = stats.net / days
  stats.avgDailyProfit = rawDailyProfit >= 0 and math.floor(rawDailyProfit + 0.5) or -math.floor(-rawDailyProfit + 0.5)
  return stats
end

local function layoutRight(panel)
  local right = panel.right
  if not right then
    return
  end
  local width = right:GetWidth()
  if not width or width <= 0 then
    width = 1100
  end

  -- 2 rows x 3 KPI cards
  local gap = 10
  local cardW = math.max(120, math.floor((width - 2 * gap) / 3))
  local cardH = 62
  for i = 1, 6 do
    local card = panel.cards[i]
    local col = (i - 1) % 3
    local row = math.floor((i - 1) / 3)
    local x = col * (cardW + gap)
    local w = col == 2 and (width - 2 * (cardW + gap)) or cardW
    local y = 38 + row * (cardH + gap)
    card:ClearAllPoints()
    card:SetPoint("TOPLEFT", right, "TOPLEFT", x, -y)
    card:SetSize(math.max(60, w), cardH)
  end

  -- Proportional cashflow bars
  local cf = panel.cashflow
  if cf then
    local trackW = math.max(40, (cf:GetWidth() or width) - 32)
    local inRatio = cf.incomeRatio or 0
    local outRatio = cf.expenseRatio or 0
    if inRatio > 0 then
      cf.incomeBar:SetWidth(math.max(2, math.floor(trackW * inRatio + 0.5)))
      cf.incomeBar:Show()
    else
      cf.incomeBar:SetWidth(1)
      cf.incomeBar:Hide()
    end
    if outRatio > 0 then
      cf.expenseBar:SetWidth(math.max(2, math.floor(trackW * outRatio + 0.5)))
      cf.expenseBar:Show()
    else
      cf.expenseBar:SetWidth(1)
      cf.expenseBar:Hide()
    end
  end

  -- 3-column summary panel
  local summary = panel.summary
  if summary then
    local sw = summary:GetWidth()
    if not sw or sw <= 0 then
      sw = width
    end
    local colW = math.max(120, math.floor((sw - 24) / 3))
    for i = 1, 3 do
      local col = summary.columns[i]
      local x = 12 + (i - 1) * colW
      local w = i == 3 and (sw - 24 - 2 * colW) or colW
      col:ClearAllPoints()
      col:SetPoint("TOPLEFT", summary, "TOPLEFT", x, -12)
      col:SetPoint("BOTTOMLEFT", summary, "BOTTOMLEFT", x, 12)
      col:SetWidth(math.max(80, w - (i < 3 and 12 or 0)))
    end
    for i = 1, 2 do
      local div = summary.dividers[i]
      div:ClearAllPoints()
      div:SetPoint("TOPLEFT", summary, "TOPLEFT", 12 + i * colW - 6, -12)
      div:SetPoint("BOTTOMLEFT", summary, "BOTTOMLEFT", 12 + i * colW - 6, 12)
    end
  end
end

local function paintRangeButtons(panel)
  for _, r in ipairs(RANGES) do
    local btn = panel.rangeButtons[r.key]
    if btn then
      local active = Dashboard.periodo == r.key
      Theme.panel(btn, active and "elegida" or "secundario", {borde = true, colorBorde = active and "acento" or "borde"})
      colorTexto(btn.texto, active and "acento" or (btn.encima and "texto" or "textoPestana"))
    end
  end
end

local function paintActivity(panel, allRows)
  local shown = math.min(#allRows, ACTIVITY_MAX)
  panel.activityEmpty:SetShown(shown == 0)
  for i = 1, ACTIVITY_MAX do
    local rowFrame = panel.activityRows[i]
    local entry = allRows[i]
    if entry then
      local _, colored, icon = itemVisual(entry.item, entry.name)
      rowFrame.itemID = entry.item
      rowFrame.icono:SetTexture(icon)
      rowFrame.nombre:SetText(colored)
      local badge = kindLabel(entry.kind)
      if (tonumber(entry.quantity) or 1) > 1 then
        badge = badge .. " x" .. tostring(entry.quantity)
      end
      rowFrame.tipo:SetText(badge)
      colorTexto(rowFrame.tipo, KIND_COLOR[entry.kind] or "apagado")
      if entry.kind == "sale" then
        rowFrame.importe:SetText(Theme.dinero(entry.net or entry.gross or 0))
      elseif entry.kind == "purchase" then
        rowFrame.importe:SetText("|cff" .. Theme.hex("rojo") .. "-" .. Theme.dineroPlano(entry.gross or 0) .. "|r")
      else
        rowFrame.importe:SetText("—")
      end
      rowFrame:Show()
    else
      rowFrame.itemID = nil
      rowFrame:Hide()
    end
  end
end

local function refresh()
  local panel = Dashboard.pagina
  if not panel then
    return
  end
  local allRows = SNF.Contabilidad.lista()
  local stats = computePeriodStats(allRows, Dashboard.periodo)
  local currentGold = (GetMoney and GetMoney()) or 0
  local invVal = inventoryValue()

  -- Empty state text (also preserves TRADE_LEDGER_EMPTY contract when no ledger activity exists)
  panel.texto:SetText(#allRows == 0 and L.t("TRADE_LEDGER_EMPTY") or "")
  panel.texto:SetShown(#allRows == 0)

  -- Left activity feed
  paintActivity(panel, allRows)

  -- Range buttons
  paintRangeButtons(panel)

  -- 6 KPI cards
  local netText, netToken = formatSignedMoney(stats.net)
  local kpiValues = {
    Theme.dinero(currentGold),
    Theme.dinero(invVal),
    Theme.dinero(stats.avgDailySales),
    netText,
    Theme.dinero(stats.topBuy),
    Theme.dinero(stats.topSale),
  }
  local kpiColors = {"texto", "texto", "texto", netToken, "texto", "texto"}
  for i = 1, 6 do
    panel.cards[i].title:SetText(L.t(KPI_KEYS[i]))
    panel.cards[i].value:SetText(kpiValues[i])
    colorTexto(panel.cards[i].value, kpiColors[i])
  end

  -- Cashflow proportional bar box
  local cf = panel.cashflow
  local peak = math.max(stats.income, stats.expenses)
  cf.incomeRatio = peak > 0 and (stats.income / peak) or 0
  cf.expenseRatio = peak > 0 and (stats.expenses / peak) or 0
  cf.incomeValue:SetText(Theme.dinero(stats.income))
  cf.expenseValue:SetText(Theme.dinero(stats.expenses))

  -- Bottom 3-column summary
  local s = panel.summary
  s.sales.rows[1].value:SetText(Theme.dinero(stats.income))
  s.sales.rows[2].value:SetText(Theme.dinero(stats.avgDailySales))
  s.sales.rows[3].value:SetText(stats.bestItem or "—")

  s.expenses.rows[1].value:SetText(Theme.dinero(stats.expenses))
  s.expenses.rows[2].value:SetText(Theme.dinero(stats.avgDailyExpenses))
  s.expenses.rows[3].value:SetText(stats.topBuyName or "—")

  local profitText, profitColor = formatSignedMoney(stats.net)
  local dailyProfitText, dailyProfitColor = formatSignedMoney(stats.avgDailyProfit)
  s.profit.rows[1].value:SetText(profitText)
  colorTexto(s.profit.rows[1].value, profitColor)
  s.profit.rows[2].value:SetText(dailyProfitText)
  colorTexto(s.profit.rows[2].value, dailyProfitColor)
  s.profit.rows[3].value:SetText(Theme.dinero(stats.fees + stats.deposits))

  layoutRight(panel)
end

function Dashboard.elegirPeriodo(periodo)
  if not RANGE_BY_KEY[periodo] then
    return
  end
  Dashboard.periodo = periodo
  if Dashboard.pagina then
    refresh()
  end
end

local function onLanguage()
  local panel = Dashboard.pagina
  if not panel then
    return
  end
  panel.activityTitle:SetText(L.t("PRINCIPAL_DASH_ACTIVITY"))
  panel.activityEmpty:SetText(L.t("PRINCIPAL_DASH_NO_ACTIVITY"))
  panel.goldTitle:SetText(L.t("PRINCIPAL_DASH_GOLD_TITLE"))
  for _, r in ipairs(RANGES) do
    local btn = panel.rangeButtons[r.key]
    if btn then
      btn.texto:SetText(L.t(r.text))
    end
  end
  panel.cashflow.incomeLabel:SetText(L.t("PRINCIPAL_DASH_TOTAL_IN"))
  panel.cashflow.expenseLabel:SetText(L.t("PRINCIPAL_DASH_TOTAL_OUT"))
  local s = panel.summary
  s.sales.header:SetText(L.t("PRINCIPAL_DASH_SEC_SALES"))
  s.sales.rows[1].label:SetText(L.t("PRINCIPAL_DASH_TOTAL_IN"))
  s.sales.rows[2].label:SetText(L.t("PRINCIPAL_DASH_AVG_DAY"))
  s.sales.rows[3].label:SetText(L.t("PRINCIPAL_DASH_BEST_ITEM"))
  s.expenses.header:SetText(L.t("PRINCIPAL_DASH_SEC_EXPENSES"))
  s.expenses.rows[1].label:SetText(L.t("PRINCIPAL_DASH_TOTAL_OUT"))
  s.expenses.rows[2].label:SetText(L.t("PRINCIPAL_DASH_AVG_DAY"))
  s.expenses.rows[3].label:SetText(L.t("PRINCIPAL_DASH_KPI_TOP_BUY") .. ":")
  s.profit.header:SetText(L.t("PRINCIPAL_DASH_SEC_PROFIT"))
  s.profit.rows[1].label:SetText(L.t("PRINCIPAL_DASH_TOTAL_PROFIT"))
  s.profit.rows[2].label:SetText(L.t("PRINCIPAL_DASH_AVG_DAY"))
  s.profit.rows[3].label:SetText(L.t("PRINCIPAL_DASH_FEES_LINE"))
  refresh()
end

local function createActivityColumn(panel)
  local left = CreateFrame("Frame", nil, panel)
  left:SetPoint("TOPLEFT", panel, "TOPLEFT", 0, 0)
  left:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 0, 0)
  left:SetWidth(LEFT_WIDTH)
  Theme.panel(left, "lateral")
  panel.left = left

  local title = Theme.letra(left:CreateFontString(nil, "OVERLAY"), "titulo", 14)
  colorTexto(title, "texto")
  title:SetPoint("TOPLEFT", left, "TOPLEFT", 14, -14)
  title:SetPoint("TOPRIGHT", left, "TOPRIGHT", -14, -14)
  title:SetJustifyH("LEFT")
  title:SetText(L.t("PRINCIPAL_DASH_ACTIVITY"))
  panel.activityTitle = title

  local divider = plana(left, "ARTWORK", 0)
  pintar(divider, "borde")
  divider:SetHeight(1)
  divider:SetPoint("TOPLEFT", left, "TOPLEFT", 12, -38)
  divider:SetPoint("TOPRIGHT", left, "TOPRIGHT", -12, -38)

  local empty = Theme.letra(left:CreateFontString(nil, "OVERLAY"), "texto")
  colorTexto(empty, "apagado")
  empty:SetPoint("TOPLEFT", left, "TOPLEFT", 14, -52)
  empty:SetPoint("TOPRIGHT", left, "TOPRIGHT", -14, -52)
  empty:SetJustifyH("LEFT")
  empty:SetWordWrap(true)
  empty:SetText(L.t("PRINCIPAL_DASH_NO_ACTIVITY"))
  panel.activityEmpty = empty

  panel.activityRows = {}
  for i = 1, ACTIVITY_MAX do
    local row = CreateFrame("Frame", nil, left)
    row:SetHeight(ACTIVITY_ROW_HEIGHT)
    row:SetPoint("TOPLEFT", left, "TOPLEFT", 10, -(44 + (i - 1) * (ACTIVITY_ROW_HEIGHT + 2)))
    row:SetPoint("TOPRIGHT", left, "TOPRIGHT", -10, -(44 + (i - 1) * (ACTIVITY_ROW_HEIGHT + 2)))
    row:EnableMouse(true)

    local bg = plana(row, "BACKGROUND", 0)
    pintar(bg, "secundario")
    bg:SetAllPoints(row)

    local icon = row:CreateTexture(nil, "OVERLAY")
    icon:SetSize(ICON_SIZE, ICON_SIZE)
    icon:SetPoint("TOPLEFT", row, "TOPLEFT", 8, -7)
    row.icono = icon

    local name = Theme.letra(row:CreateFontString(nil, "OVERLAY"), "tabla")
    name:SetPoint("LEFT", icon, "RIGHT", 6, 0)
    name:SetPoint("RIGHT", row, "RIGHT", -8, 0)
    name:SetJustifyH("LEFT")
    name:SetWordWrap(false)
    row.nombre = name

    local kind = Theme.letra(row:CreateFontString(nil, "OVERLAY"), "cabecera")
    kind:SetPoint("BOTTOMLEFT", row, "BOTTOMLEFT", 8, 6)
    kind:SetJustifyH("LEFT")
    row.tipo = kind

    local amount = Theme.letra(row:CreateFontString(nil, "OVERLAY"), "tablaNegrita")
    amount:SetPoint("BOTTOMRIGHT", row, "BOTTOMRIGHT", -8, 6)
    amount:SetJustifyH("RIGHT")
    row.importe = amount

    row:SetScript("OnEnter", proteger(function(self)
      local UI = rawget(SNF, "UIComercio")
      if self.itemID and UI and UI.tooltipObjeto then
        UI.tooltipObjeto(self, {item = self.itemID})
      end
    end))
    row:SetScript("OnLeave", proteger(function(self)
      local UI = rawget(SNF, "UIComercio")
      if UI and UI.esconderTooltipObjeto then
        UI.esconderTooltipObjeto(self, true)
      end
    end))

    row:Hide()
    panel.activityRows[i] = row
  end
end

local function createSummaryColumn(parent, titleKey, rowKeys)
  local col = CreateFrame("Frame", nil, parent)
  local header = Theme.letra(col:CreateFontString(nil, "OVERLAY"), "etiqueta", 11)
  colorTexto(header, "acento")
  header:SetPoint("TOPLEFT", col, "TOPLEFT", 0, 0)
  header:SetJustifyH("LEFT")
  header:SetText(L.t(titleKey))

  local rows = {}
  for i, key in ipairs(rowKeys) do
    local y = 24 + (i - 1) * 24
    local lbl = Theme.letra(col:CreateFontString(nil, "OVERLAY"), "texto")
    colorTexto(lbl, "apagado")
    lbl:SetPoint("TOPLEFT", col, "TOPLEFT", 0, -y)
    lbl:SetJustifyH("LEFT")
    lbl:SetText(key == "PRINCIPAL_DASH_KPI_TOP_BUY" and (L.t(key) .. ":") or L.t(key))

    local val = Theme.letra(col:CreateFontString(nil, "OVERLAY"), "tablaNegrita")
    colorTexto(val, "texto")
    val:SetPoint("TOPRIGHT", col, "TOPRIGHT", 0, -y)
    val:SetPoint("LEFT", lbl, "RIGHT", 8, 0)
    val:SetJustifyH("RIGHT")
    val:SetWordWrap(false)
    rows[i] = {label = lbl, value = val}
  end
  return {frame = col, header = header, rows = rows}
end

local function createRightArea(panel)
  local right = CreateFrame("Frame", nil, panel)
  right:SetPoint("TOPLEFT", panel, "TOPLEFT", RIGHT_LEFT, -14)
  right:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -MARGIN, MARGIN)
  panel.right = right

  local goldTitle = Theme.letra(right:CreateFontString(nil, "OVERLAY"), "titulo", 16)
  colorTexto(goldTitle, "texto")
  goldTitle:SetPoint("TOPLEFT", right, "TOPLEFT", 0, -2)
  goldTitle:SetText(L.t("PRINCIPAL_DASH_GOLD_TITLE"))
  panel.goldTitle = goldTitle

  panel.rangeButtons = {}
  local prevBtn
  for i = #RANGES, 1, -1 do
    local r = RANGES[i]
    local btn = botonBase(right, function()
      Dashboard.elegirPeriodo(r.key)
    end)
    btn:SetSize(48, 24)
    if prevBtn then
      btn:SetPoint("RIGHT", prevBtn, "LEFT", -6, 0)
    else
      btn:SetPoint("TOPRIGHT", right, "TOPRIGHT", 0, 0)
    end
    local text = Theme.letra(btn:CreateFontString(nil, "OVERLAY"), "boton", 11)
    text:SetPoint("CENTER", btn, "CENTER", 0, 0)
    text:SetText(L.t(r.text))
    btn.texto = text
    btn:SetScript("OnEnter", proteger(function(self)
      self.encima = true
      paintRangeButtons(panel)
    end))
    btn:SetScript("OnLeave", proteger(function(self)
      self.encima = false
      paintRangeButtons(panel)
    end))
    panel.rangeButtons[r.key] = btn
    prevBtn = btn
  end

  -- 6 KPI cards (2 rows x 3)
  panel.cards = {}
  for i = 1, 6 do
    local card = P.tarjeta(right, {})
    card.title = Theme.letra(card:CreateFontString(nil, "OVERLAY"), "mayusculas", 10)
    colorTexto(card.title, "apagado")
    card.title:SetPoint("TOPLEFT", card, "TOPLEFT", 12, -10)
    card.title:SetPoint("TOPRIGHT", card, "TOPRIGHT", -12, -10)
    card.title:SetJustifyH("LEFT")
    card.title:SetWordWrap(false)

    card.value = Theme.letra(card:CreateFontString(nil, "OVERLAY"), "titulo", 15)
    colorTexto(card.value, "texto")
    card.value:SetPoint("TOPLEFT", card, "TOPLEFT", 12, -28)
    card.value:SetPoint("TOPRIGHT", card, "TOPRIGHT", -12, -28)
    card.value:SetJustifyH("LEFT")
    card.value:SetWordWrap(false)
    panel.cards[i] = card
  end

  -- Bottom 3-column summary panel
  local summary = CreateFrame("Frame", nil, right)
  summary:SetHeight(124)
  summary:SetPoint("BOTTOMLEFT", right, "BOTTOMLEFT", 0, 0)
  summary:SetPoint("BOTTOMRIGHT", right, "BOTTOMRIGHT", 0, 0)
  Theme.panel(summary, "lateral", {borde = true})
  local salesCol = createSummaryColumn(summary, "PRINCIPAL_DASH_SEC_SALES",
    {"PRINCIPAL_DASH_TOTAL_IN", "PRINCIPAL_DASH_AVG_DAY", "PRINCIPAL_DASH_BEST_ITEM"})
  local expCol = createSummaryColumn(summary, "PRINCIPAL_DASH_SEC_EXPENSES",
    {"PRINCIPAL_DASH_TOTAL_OUT", "PRINCIPAL_DASH_AVG_DAY", "PRINCIPAL_DASH_KPI_TOP_BUY"})
  local profCol = createSummaryColumn(summary, "PRINCIPAL_DASH_SEC_PROFIT",
    {"PRINCIPAL_DASH_TOTAL_PROFIT", "PRINCIPAL_DASH_AVG_DAY", "PRINCIPAL_DASH_FEES_LINE"})
  local dividers = {}
  for i = 1, 2 do
    local div = plana(summary, "ARTWORK", 0)
    pintar(div, "borde")
    div:SetWidth(1)
    dividers[i] = div
  end
  summary.sales = salesCol
  summary.expenses = expCol
  summary.profit = profCol
  summary.columns = {salesCol.frame, expCol.frame, profCol.frame}
  summary.dividers = dividers
  panel.summary = summary

  -- Static proportional cashflow bar box (zero OnUpdate / animation)
  local cf = CreateFrame("Frame", nil, right)
  cf:SetPoint("TOPLEFT", right, "TOPLEFT", 0, -184)
  cf:SetPoint("BOTTOMRIGHT", summary, "TOPRIGHT", 0, 12)
  Theme.panel(cf, "hundido", {borde = true})

  local inLabel = Theme.letra(cf:CreateFontString(nil, "OVERLAY"), "etiqueta")
  colorTexto(inLabel, "texto")
  inLabel:SetPoint("TOPLEFT", cf, "TOPLEFT", 16, -22)
  inLabel:SetText(L.t("PRINCIPAL_DASH_TOTAL_IN"))

  local inVal = Theme.letra(cf:CreateFontString(nil, "OVERLAY"), "tablaNegrita")
  colorTexto(inVal, "texto")
  inVal:SetPoint("TOPRIGHT", cf, "TOPRIGHT", -16, -22)
  inVal:SetJustifyH("RIGHT")

  local inTrack = plana(cf, "ARTWORK", 0)
  pintar(inTrack, "secundario")
  inTrack:SetHeight(16)
  inTrack:SetPoint("TOPLEFT", cf, "TOPLEFT", 16, -42)
  inTrack:SetPoint("TOPRIGHT", cf, "TOPRIGHT", -16, -42)

  local inBar = plana(cf, "OVERLAY", 0)
  pintar(inBar, "verde")
  inBar:SetHeight(16)
  inBar:SetPoint("TOPLEFT", inTrack, "TOPLEFT", 0, 0)
  inBar:Hide()

  local outLabel = Theme.letra(cf:CreateFontString(nil, "OVERLAY"), "etiqueta")
  colorTexto(outLabel, "texto")
  outLabel:SetPoint("TOPLEFT", cf, "TOPLEFT", 16, -78)
  outLabel:SetText(L.t("PRINCIPAL_DASH_TOTAL_OUT"))

  local outVal = Theme.letra(cf:CreateFontString(nil, "OVERLAY"), "tablaNegrita")
  colorTexto(outVal, "texto")
  outVal:SetPoint("TOPRIGHT", cf, "TOPRIGHT", -16, -78)
  outVal:SetJustifyH("RIGHT")

  local outTrack = plana(cf, "ARTWORK", 0)
  pintar(outTrack, "secundario")
  outTrack:SetHeight(16)
  outTrack:SetPoint("TOPLEFT", cf, "TOPLEFT", 16, -98)
  outTrack:SetPoint("TOPRIGHT", cf, "TOPRIGHT", -16, -98)

  local outBar = plana(cf, "OVERLAY", 0)
  pintar(outBar, "rojo")
  outBar:SetHeight(16)
  outBar:SetPoint("TOPLEFT", outTrack, "TOPLEFT", 0, 0)
  outBar:Hide()

  local emptyHint = Theme.letra(cf:CreateFontString(nil, "OVERLAY"), "texto")
  colorTexto(emptyHint, "apagado")
  emptyHint:SetPoint("BOTTOMLEFT", cf, "BOTTOMLEFT", 16, 14)
  emptyHint:SetPoint("BOTTOMRIGHT", cf, "BOTTOMRIGHT", -16, 14)
  emptyHint:SetJustifyH("LEFT")
  emptyHint:SetWordWrap(true)
  panel.texto = emptyHint

  cf.incomeLabel = inLabel
  cf.incomeValue = inVal
  cf.incomeTrack = inTrack
  cf.incomeBar = inBar
  cf.expenseLabel = outLabel
  cf.expenseValue = outVal
  cf.expenseTrack = outTrack
  cf.expenseBar = outBar
  cf.incomeRatio = 0
  cf.expenseRatio = 0
  panel.cashflow = cf

  right:SetScript("OnSizeChanged", proteger(function()
    layoutRight(panel)
  end))
end

local function onLiveRefresh()
  if isVisible() then
    refresh()
  end
end

SNF.Principal.registrar("dashboard", {
  crear = function(panel)
    Dashboard.pagina = panel
    createActivityColumn(panel)
    createRightArea(panel)
    refresh()
  end,
  mostrar = function()
    SNF.Eventos.escuchar("PLAYER_MONEY", onLiveRefresh)
    SNF.Eventos.escuchar("BAG_UPDATE_DELAYED", onLiveRefresh)
    refresh()
  end,
  ocultar = function()
    SNF.Eventos.dejar("PLAYER_MONEY", onLiveRefresh)
    SNF.Eventos.dejar("BAG_UPDATE_DELAYED", onLiveRefresh)
    local UI = rawget(SNF, "UIComercio")
    if UI and UI.esconderTooltipObjeto then
      UI.esconderTooltipObjeto(nil, true)
    end
  end,
  idioma = onLanguage,
})

SNF.Eventos.escuchar("SNF_TRADE_LEDGER", onLiveRefresh)
