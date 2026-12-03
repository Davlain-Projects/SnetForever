local SNF = SnetForever
local P, L, Theme = SNF.Piezas, SNF.L, SNF.Tema
local Orders, Owned, Window = SNF.AuctionOrders, SNF.MisSubastas, SNF.SubastaVentana
local sell, mine

local floor, max, min = math.floor, math.max, math.min
local proteger = P.proteger
local pintar = P.interno.pintar
local plana = P.interno.plana
local colorTexto = P.interno.colorTexto
local botonBase = P.interno.botonBase
local sinTecladoEnCombate = P.interno.sinTecladoEnCombate

local C = {
  SEP = SNF.Arbol.SEP,
  ESTRELLA = "Interface\\TargetingFrame\\UI-RaidTargetingIcon_1",
  ICONO_DESCONOCIDO = "Interface\\Icons\\INV_Misc_QuestionMark",
  PANEL_W = 251,
  PANEL_L = 12,
  PANEL_T = 4,
  PANEL_B = 11,
  COL_X = 279,
  COL_R = 17,
  PAD = 12,
  GAP = 8,
  TOP = 8,
  BOT = 10,
  ROW_H = 22,
  BTN_H = 26,
  PRESET_H = 72,
  CARD_H = 112,
  BAR_H = 24,
  BAR_ALPHA = 0.32,
  TIEMPO = {VERDE = 24 * 3600, NARANJA = 12 * 3600, AMARILLO = 2 * 3600},
  FORMULA_ISSUES = {
    preciominimo = true, precionormal = true, preciomaximo = true, rebaja = true,
    umbralreponer = true, reservaenbolsas = true, caducadasmaximas = true,
    normal_bajo_minimo = true, maximo_bajo_minimo = true, precio_invalido = true,
    invalid_limit = true, incomplete = true, rejected = true, action_timeout = true, scan_timeout = true,
  },
}

local UI, Sell, Mine = {}, {}, {}

---------------------------------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------------------------------

function UI.label(parent, role, size, justify)
  local text = Theme.letra(parent:CreateFontString(nil, "OVERLAY"), role or "texto", size)
  text:SetJustifyH(justify or "LEFT")
  return text
end

function UI.column(key, textKey, options)
  options.clave, options.titulo = key, L.t(textKey)
  options.textoClave = textKey
  return options
end

function UI.gold(value)
  return value ~= nil and Theme.dinero(value) or "—"
end

function UI.inCombat()
  local purchase = rawget(SNF, "Compra")
  return (purchase and purchase.combate and purchase.combate()) or (InCombatLockdown and InCombatLockdown()) or false
end

function UI.calidadHex(calidad)
  local U = rawget(SNF, "UIComercio")
  local col = U and U.colorCalidad and U.colorCalidad(calidad) or {1, 1, 1}
  return string.format("%02x%02x%02x",
    floor((col[1] or 1) * 255 + 0.5), floor((col[2] or 1) * 255 + 0.5), floor((col[3] or 1) * 255 + 0.5))
end

function UI.textoObjeto(name, calidad, icono, prefijo, sufijo)
  local tex = icono or C.ICONO_DESCONOCIDO
  local clean = tostring(name or ""):gsub("|", "")
  return (prefijo or "") .. "|T" .. tostring(tex) .. ":14:14:0:0|t |cff"
    .. UI.calidadHex(calidad) .. clean .. "|r" .. (sufijo or "")
end

function UI.dot(token, done)
  return "|cff" .. Theme.hex(token) .. (done and "✓" or "●") .. "|r "
end

function UI.hojaGrupo(route)
  if not route or route == "" then return L.t("PRINCIPAL_GRUPOS_BASE") end
  return string.match(route, "([^" .. C.SEP .. "]*)$") or route
end

function UI.nivelGrupo(route)
  if not route or route == "" then return 0 end
  local _, count = string.gsub(route, C.SEP, "")
  return count + 1
end

function UI.tokenNivel(nivel)
  if not nivel or nivel <= 0 then return "base" end
  return "nivel" .. (((floor(nivel) - 1) % 5) + 1)
end

function UI.grupoColoreado(route)
  local leaf = UI.hojaGrupo(route):gsub("|", "")
  return "|cff" .. Theme.hex(UI.tokenNivel(UI.nivelGrupo(route))) .. leaf .. "|r"
end

function UI.groupTitle(route)
  return route ~= "" and route:gsub(C.SEP, " / ") or L.t("PRINCIPAL_GRUPOS_BASE")
end

function UI.selectedGroup(marks, route)
  route = route or ""
  for path in pairs(marks) do
    if path == route or string.sub(route, 1, #path + 1) == path .. C.SEP then return true end
  end
  return false
end

function UI.tooltip(owner, texto)
  local tt = rawget(_G, "GameTooltip")
  if not tt or (tt.IsForbidden and tt:IsForbidden()) then return end
  tt:SetOwner(owner, "ANCHOR_BOTTOM")
  tt:SetText(texto, 1, 1, 1, 1, true)
  tt:Show()
end

function UI.sinTooltip()
  local tt = rawget(_G, "GameTooltip")
  if tt and not (tt.IsForbidden and tt:IsForbidden()) then tt:Hide() end
end

function UI.conTooltip(frame, textoFn)
  local enter, leave = frame:GetScript("OnEnter"), frame:GetScript("OnLeave")
  frame:SetScript("OnEnter", proteger(function(self, ...)
    if enter then enter(self, ...) end
    local text = textoFn(self)
    if text then UI.tooltip(self, text) end
  end))
  frame:SetScript("OnLeave", proteger(function(self, ...)
    if leave then leave(self, ...) end
    UI.sinTooltip()
  end))
end

function UI.alEntrarObjeto(fila, marco)
  if not fila or fila.seccion or not (fila.enlace or fila.item) then return end
  local U = rawget(SNF, "UIComercio")
  if U and U.tooltipObjeto then
    U.tooltipObjeto(marco, {enlace = fila.enlace, item = fila.item, clave = fila.clave})
  end
end

function UI.alSalirObjeto(marco)
  local U = rawget(SNF, "UIComercio")
  if U and U.esconderTooltipObjeto then
    U.esconderTooltipObjeto(marco, true)
  end
end

function UI.envolverClicObjeto(tbl)
  local orig = tbl.pulsarFila
  function tbl:pulsarFila(f)
    local fila = f and f.fila
    if fila and not fila.seccion then
      local U = rawget(SNF, "UIComercio")
      if U and U.clicModificado and U.clicModificado(fila.enlace, fila.item) then
        return
      end
    end
    return orig(self, f)
  end
end

function UI.ratonSobre(marco)
  local ok, r = pcall(marco.IsMouseOver, marco)
  return ok and r == true
end

function UI.comercioGuardado(crear)
  if crear then pcall(SNF.Guardado.preparar) end
  local account = rawget(_G, "SnetForeverCuenta")
  local commerce = type(account) == "table" and account.comercio
  return type(commerce) == "table" and commerce or nil
end

function UI.gruposSubasta(crear)
  local c = UI.comercioGuardado(crear)
  if not c then return nil end
  if type(c.gruposSubasta) ~= "table" then
    if not crear or c.gruposSubasta ~= nil then return nil end
    c.gruposSubasta = {}
  end
  return c.gruposSubasta
end

function UI.presets(crear)
  local c = UI.comercioGuardado(crear)
  if not c then return nil end
  if c.auctionScans == nil and crear then c.auctionScans = {recent = {}, favorites = {}} end
  local saved = c.auctionScans
  if type(saved) == "table" and type(saved.recent) == "table" and type(saved.favorites) == "table" then
    return saved
  end
end

function UI.nodosArbol()
  local datos = rawget(SNF, "Arbol")
  local raiz = {clave = "", texto = L.t("PRINCIPAL_GRUPOS_BASE"), nivel = 0, hijos = {}}
  local porClave = {[""] = raiz}
  if datos then
    for _, ruta in ipairs(datos.ordenadas()) do
      local padre = porClave[string.match(ruta, "^(.*)" .. C.SEP .. "[^" .. C.SEP .. "]*$") or ""]
      if padre then
        local n = {clave = ruta, texto = UI.hojaGrupo(ruta), nivel = (padre.nivel or 0) + 1, hijos = {}}
        padre.hijos[#padre.hijos + 1] = n
        porClave[ruta] = n
      end
    end
  end
  return raiz
end

function UI.gruposMarcados()
  local selected, count = {}, 0
  local saved = UI.gruposSubasta(false) or {}
  local tree = rawget(SNF, "Arbol")
  for _, route in ipairs(tree and tree.ordenadas() or {}) do
    if saved[route] == true then
      selected[route] = true
      count = count + 1
    end
  end
  return selected, count
end

function UI.presetLabel(preset)
  local names = {}
  for _, route in ipairs(preset.routes) do
    names[#names + 1] = UI.grupoColoreado(route)
  end
  local n = #preset.routes
  local key
  if preset.mode == "post" then
    key = n == 1 and "SUBASTA_PRESET_POST_1" or "SUBASTA_PRESET_POST_N"
  else
    key = n == 1 and "SUBASTA_PRESET_CANCEL_1" or "SUBASTA_PRESET_CANCEL_N"
  end
  if n == 1 then
    return L.t(key, names[1] or "")
  end
  return L.t(key, n, table.concat(names, ", "))
end

function UI.issueText(code)
  if not code then return L.t("TRADE_ORDER_INELIGIBLE") end
  local upper = "TRADE_ORDER_" .. string.upper(code)
  local text = L.t(upper)
  return text ~= upper and text or L.t("TRADE_ORDER_INELIGIBLE")
end

function UI.durationBand(seconds)
  if not seconds then return "unknown" end
  if seconds < 1800 then return "short" end
  if seconds < 7200 then return "medium" end
  return "long"
end

function UI.tiempoTexto(seconds)
  local t = tonumber(seconds)
  if not t then return "—", "apagado" end
  t = max(0, floor(t))
  local color = t > C.TIEMPO.VERDE and "verde" or t >= C.TIEMPO.NARANJA and "naranja"
    or t >= C.TIEMPO.AMARILLO and "amarillo" or "rojo"
  if t < 60 then
    return L.t("SUBASTA_RES_TIEMPO_MENOS"), color
  elseif t < 3600 then
    return L.t("SUBASTA_RES_TIEMPO_M", floor(t / 60)), color
  end
  return L.t("SUBASTA_RES_TIEMPO_H", floor(t / 3600)), color
end

function UI.botonSalir(parent, onClick)
  local b = botonBase(parent, onClick)
  local fs = UI.label(b, "texto", 12, "LEFT")
  fs:SetWordWrap(false)
  fs:SetPoint("LEFT", b, "LEFT", 0, 0)
  colorTexto(fs, "acento")
  fs:SetText(L.t("SUBASTA_RES_SALIR"))
  b.texto = fs
  b:SetSize(max(100, math.ceil(Theme.anchoTexto(fs)) + 6), C.ROW_H)
  b:SetScript("OnEnter", proteger(function(self) colorTexto(self.texto, "texto") end))
  b:SetScript("OnLeave", proteger(function(self) colorTexto(self.texto, "acento") end))
  function b:ponerTexto(t)
    self.texto:SetText(t or "")
    self:SetWidth(max(80, math.ceil(Theme.anchoTexto(self.texto)) + 6))
  end
  return b
end

function UI.barraProgreso(parent)
  local frame = CreateFrame("Frame", nil, parent)
  frame:SetHeight(C.BAR_H)
  Theme.panel(frame, "hundido", {borde = true})
  local fill = plana(frame, "ARTWORK", 0)
  fill:SetPoint("TOPLEFT", frame, "TOPLEFT", 1, -1)
  fill:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", 1, 1)
  local ac = Theme.color("acento")
  fill:SetVertexColor(ac[1], ac[2], ac[3], C.BAR_ALPHA)
  fill:SetWidth(1)
  fill:Hide()
  local text = UI.label(frame, "texto", 12, "CENTER")
  text:SetPoint("LEFT", frame, "LEFT", 6, 0)
  text:SetPoint("RIGHT", frame, "RIGHT", -6, 0)
  text:SetWordWrap(false)
  colorTexto(text, "texto")
  frame.relleno, frame.texto = fill, text
  function frame:poner(ratio, labelText)
    self.texto:SetText(labelText or "")
    local r = max(0, min(1, tonumber(ratio) or 0))
    local usable = max(0, (self:GetWidth() or 0) - 2)
    if r <= 0 or usable <= 0 then
      self.relleno:Hide()
    else
      self.relleno:SetWidth(max(1, floor(usable * r + 0.5)))
      self.relleno:Show()
    end
  end
  return frame
end

function UI.actualizarCabeceras(tbl, cols)
  for _, c in ipairs(cols) do
    local header = tbl.cabeceras[c.clave]
    if header and c.textoClave then
      header.texto:SetText(L.t(c.textoClave))
    end
  end
end

function UI.postDot(row)
  if row.result == "posted" or row.result == "skipped" then
    return UI.dot("apagado", true)
  end
  local draft = row.draft
  if row.blocked or row.issue then
    local code = string.lower(row.issue or (draft and draft.motivo) or "")
    return UI.dot(C.FORMULA_ISSUES[code] and "rojo" or "naranja", false)
  end
  if draft and draft.publicar then
    if draft.confirmar or (draft.avisos and #draft.avisos > 0) then
      return UI.dot("naranja", false)
    end
    return UI.dot("verde", false)
  end
  return UI.dot("naranja", false)
end

function UI.cancelDot(row)
  if row.result == "cancelled" or row.result == "skipped" then
    return UI.dot("apagado", true)
  end
  local draft = row.draft
  if draft and draft.cancelar then
    return UI.dot("verde", false)
  end
  local code = string.lower(row.issue or (draft and draft.motivo) or "")
  if code == "bien" or code == "no_volveria" then
    return UI.dot("naranja", false)
  end
  if code ~= "" then
    return UI.dot("rojo", false)
  end
  return UI.dot("apagado", false)
end

function UI.veredictoPost(row, task, activeRow, waiting)
  if not row then
    return L.t("SUBASTA_INSPECT_EMPTY"), "apagado"
  end
  if task and task.mode == "post" and Orders.postUnverified() then
    return L.t("TRADE_ORDER_POST_UNVERIFIED"), "naranja"
  end
  if waiting and row == activeRow then
    return L.t("TRADE_WAIT_RESULT", row.name), "acento"
  end
  if row.result == "posted" then
    return L.t("TRADE_ORDER_POSTED"), "verde"
  end
  if row.result == "skipped" then
    return L.t("TRADE_ORDER_SKIPPED"), "apagado"
  end
  local draft = row.draft
  if draft and draft.publicar then
    if row.issue then
      return UI.issueText(row.issue), "rojo"
    end
    local p = draft.precios
    local msg, col = L.t("TRADE_READY"), "verde"
    if draft.motivo == "rebaja" and p then
      msg = L.t("SUBASTA_VERDICT_UNDERCUT", UI.gold(draft.precioUnidad), UI.gold(p.minimo), UI.gold(p.maximo))
    elseif draft.motivo == "mia" then
      msg = L.t("SUBASTA_VERDICT_MATCH_OWN", UI.gold(draft.precioUnidad))
    elseif draft.motivo == "normal" then
      msg = L.t("SUBASTA_VERDICT_NORMAL", UI.gold(draft.precioUnidad))
    elseif draft.motivo == "bajo_minimo" and p then
      msg = L.t("SUBASTA_VERDICT_BELOW_MIN_RESET", UI.gold(draft.competidorMin), UI.gold(p.minimo), UI.gold(draft.precioUnidad))
      col = "naranja"
    elseif draft.motivo == "sobre_maximo" and p then
      msg = L.t("SUBASTA_VERDICT_ABOVE_MAX_POST", UI.gold(draft.competidorMin), UI.gold(p.maximo), UI.gold(draft.precioUnidad))
    end
    if draft.confirmar then
      local wKey = draft.confirmar.motivo == "bajo_vendedor" and "TRADE_LOW_VENDOR" or "TRADE_LOW_MARKET"
      return L.t(wKey, UI.gold(draft.confirmar.precio), UI.gold(draft.confirmar.referencia)), "naranja"
    end
    return msg, col
  end
  if draft and draft.motivo == "bajo_minimo" and draft.precios and draft.competidorMin then
    return L.t("SUBASTA_VERDICT_BELOW_MIN_SKIP", UI.gold(draft.competidorMin), UI.gold(draft.precios.minimo)), "naranja"
  end
  if draft and draft.motivo == "sobre_maximo" and draft.precios and draft.competidorMin then
    return L.t("SUBASTA_VERDICT_ABOVE_MAX_SKIP", UI.gold(draft.competidorMin), UI.gold(draft.precios.maximo)), "naranja"
  end
  local issue = row.issue or (draft and draft.motivo)
  local code = string.lower(issue or "")
  return UI.issueText(issue), C.FORMULA_ISSUES[code] and "rojo" or "naranja"
end

function UI.cancelInfo(row)
  if row.result == "cancelled" then
    return L.t("TRADE_ORDER_CANCELLED"), "apagado"
  end
  if row.result == "skipped" then
    return L.t("TRADE_ORDER_SKIPPED"), "apagado"
  end
  local draft = row.draft
  if draft and draft.cancelar then
    if draft.motivo == "rebajada" then
      return L.t("SUBASTA_CANCEL_READY_UNDERCUT", UI.gold(draft.masBarata), UI.gold(draft.nuevo)), "naranja"
    end
    return L.t("SUBASTA_CANCEL_READY_HIGHER", UI.gold(draft.nuevo)), "verde"
  end
  if draft then
    if draft.motivo == "bien" then
      return L.t("SUBASTA_CANCEL_KEEP_LOWEST"), "verde"
    elseif draft.motivo == "no_volveria" then
      return L.t("SUBASTA_CANCEL_KEEP_BELOW_MIN"), "apagado"
    end
  end
  if row.issue then
    local code = string.lower(row.issue)
    return UI.issueText(row.issue), C.FORMULA_ISSUES[code] and "rojo" or "naranja"
  end
  return "—", "apagado"
end

function UI.construirEscalera(row)
  if not row then return {} end
  local entries = {}
  local draft = row.draft
  local prices = draft and draft.precios
  if prices then
    if prices.minimo then
      entries[#entries + 1] = {clave = "div:min", seccion = true, sort = prices.minimo, rank = 1,
        label = L.t("SUBASTA_LADDER_MIN", UI.gold(prices.minimo)), color = "amarillo", qty = ""}
    end
    if prices.normal then
      entries[#entries + 1] = {clave = "div:normal", seccion = true, sort = prices.normal, rank = 2,
        label = L.t("SUBASTA_LADDER_NORMAL", UI.gold(prices.normal)), color = "acento", qty = ""}
    end
    if prices.maximo then
      entries[#entries + 1] = {clave = "div:max", seccion = true, sort = prices.maximo, rank = 3,
        label = L.t("SUBASTA_LADDER_MAX", UI.gold(prices.maximo)), color = "azul", qty = ""}
    end
  end
  if draft and draft.publicar and draft.precioUnidad then
    entries[#entries + 1] = {clave = "your_post", sort = draft.precioUnidad, rank = 4, isYourPost = true,
      label = L.t("SUBASTA_LADDER_YOUR_POST", UI.gold(draft.precioUnidad)), color = "verde",
      qty = row.remaining or draft.unidades or 0}
  end
  local market = row.market or {}
  for i, tier in ipairs(market) do
    local p = tier.precioUnidad
    entries[#entries + 1] = {clave = "mkt:" .. i, sort = p, rank = 5, own = tier.mia == true,
      label = tier.mia and L.t("SUBASTA_LADDER_OWN", UI.gold(p)) or UI.gold(p),
      color = tier.mia and "acento" or "texto", qty = tier.cantidad or 0}
  end
  table.sort(entries, function(a, b)
    if a.sort ~= b.sort then return a.sort < b.sort end
    if a.rank ~= b.rank then return a.rank < b.rank end
    return a.clave < b.clave
  end)
  if #market == 0 then
    entries[#entries + 1] = {clave = "empty", seccion = true,
      label = L.t("SUBASTA_LADDER_EMPTY"), color = "apagado", qty = ""}
  end
  return entries
end

---------------------------------------------------------------------------------------------------
-- Shared Action / Order Painting
---------------------------------------------------------------------------------------------------

function UI.orderLine(panel, row, task, waiting)
  if task and task.phase == "scan" then
    return L.t("TRADE_SCAN_PROGRESS", task.scanned, #task.jobs), nil
  end
  if task and task.mode == "post" and Orders.postUnverified() then
    return L.t("TRADE_ORDER_POST_UNVERIFIED"), nil
  end
  if not row then
    if task and task.issue then return UI.issueText(task.issue), nil end
    if panel.kind == "mine" then return L.t("SUBASTA_MIS_SELECT_CANCEL"), nil end
    return L.t(task and "TRADE_QUEUE_DONE" or "TRADE_CHOOSE_AUCTION"), nil
  end
  if waiting then return L.t("TRADE_WAIT_RESULT", row.name), nil end
  if row.issue then return row.name .. " · " .. UI.issueText(row.issue), nil end
  if task.mode == "cancel" then
    local cost = Orders.cancelCost(row)
    local detail = L.t("TRADE_CANCEL_DETAIL", row.name, UI.gold(cost))
    if row.operation and row.draft then
      local info = UI.cancelInfo(row)
      detail = row.name .. " · " .. row.operation .. " · " .. info
    end
    if cost == nil then return detail, nil end
    return detail, L.t("TRADE_CANCEL"), {row = row, cost = cost}
  end
  local plan = row.draft
  local quote = Orders.postQuote(row)
  if not quote then return row.name .. " · " .. L.t("TRADE_ORDER_CHANGED"), nil end
  local quantity = quote.quantity
  local amount = UI.gold(plan.precioUnidad * quantity)
  local detail = L.t("TRADE_POST_DETAIL", row.name, quantity, UI.gold(plan.precioUnidad), plan.horas)
  detail = detail .. " · " .. L.t("TRADE_LEDGER_DEPOSIT") .. " " .. UI.gold(quote.deposit)
  local confirm = row.gameConfirmation or row.lowQuantity
  return detail, L.t(confirm and "TRADE_CONFIRM_POST" or "TRADE_POST", quantity, amount), quote
end

function UI.paintReady(panel)
  local disabled = not (panel.canAct and Orders.enabled())
  if panel.action.snfApagado ~= disabled then
    panel.action:ponerApagado(disabled)
  end
end

function UI.paintOrder(panel)
  local task, row, waiting = Orders.estado()
  local status, text, quote = UI.orderLine(panel, row, task, waiting)
  if panel.status then panel.status:SetText(status) end
  local defaultKey = (panel.kind == "mine" or (task and task.mode == "cancel")) and "TRADE_CANCEL" or "TRADE_POST_DEFAULT"
  panel.action:ponerTexto(text or L.t(defaultKey))
  panel.canAct = text ~= nil
  panel.actionQuote = quote
  UI.paintReady(panel)
  panel.skip:ponerTexto(L.t("TRADE_SKIP"))
  panel.skip:ponerApagado(not row or waiting or (task and task.phase ~= "ready"))
end

---------------------------------------------------------------------------------------------------
-- Subasta (Sell / Cancel) Tab
---------------------------------------------------------------------------------------------------

function Sell.paintScanButtons(panel)
  if not panel or not panel.postScan then return end
  local _, count = UI.gruposMarcados()
  local disabled = count == 0 or UI.inCombat()
  panel.postScan:ponerApagado(disabled)
  panel.cancelScan:ponerApagado(disabled)
end

function Sell.toggleGroup(panel, clave)
  local g = clave ~= "" and UI.gruposSubasta(true)
  if not g then return end
  local rutas = {clave}
  local datos = rawget(SNF, "Arbol")
  if datos then
    local prefijo = clave .. C.SEP
    for _, ruta in ipairs(datos.ordenadas()) do
      if string.sub(ruta, 1, #prefijo) == prefijo then
        rutas[#rutas + 1] = ruta
      end
    end
  end
  local entero = true
  for _, ruta in ipairs(rutas) do
    if g[ruta] ~= true then entero = false; break end
  end
  for _, ruta in ipairs(rutas) do
    g[ruta] = (not entero) or nil
  end
  panel.groupTree:repintar()
  Sell.paintScanButtons(panel)
end

function Sell.runPreset(panel, mode, marks)
  if not next(marks) then return end
  local copy = {}
  for route in pairs(marks) do copy[route] = true end
  panel.lastScan = {mode = mode, marks = copy}
  if not Orders.escanear(mode, function(row) return UI.selectedGroup(copy, row.route or row.ruta) end) then
    return
  end
  local saved = UI.presets(true)
  if not saved then return end
  local routes = {}
  for route in pairs(copy) do routes[#routes + 1] = route end
  table.sort(routes)
  local id = mode .. "\001" .. table.concat(routes, "\001")
  for i = #saved.recent, 1, -1 do
    if saved.recent[i].id == id then table.remove(saved.recent, i) end
  end
  table.insert(saved.recent, 1, {id = id, mode = mode, routes = routes})
  if #saved.recent > 12 then table.remove(saved.recent) end
  Sell.paintPresets(panel)
end

function Sell.isFavorite(id)
  local saved = UI.presets(false)
  for _, fav in ipairs(saved and saved.favorites or {}) do
    if fav.id == id then return true end
  end
  return false
end

function Sell.toggleFavorite(panel, preset)
  local saved = UI.presets(true)
  if not saved or not preset then return end
  for i, fav in ipairs(saved.favorites) do
    if fav.id == preset.id then
      table.remove(saved.favorites, i)
      Sell.paintPresets(panel)
      return
    end
  end
  table.insert(saved.favorites, 1, preset)
  if #saved.favorites > 20 then table.remove(saved.favorites) end
  Sell.paintPresets(panel)
end

function Sell.paintStar(row)
  local e = row.estrella
  if row.favorita then
    e.icono:SetVertexColor(1, 1, 1, 1)
  else
    pintar(e.icono, "apagado")
  end
  e:SetShown(row.sobre == true)
  row.resalte:SetShown(row.sobre == true)
end

function Sell.createPresetRow(panel, index)
  local content = panel.presetScroll.contenido
  local f = botonBase(content, function(self)
    if not self.preset then return end
    local marks = {}
    for _, route in ipairs(self.preset.routes or {}) do marks[route] = true end
    Sell.runPreset(panel, self.preset.mode, marks)
  end)
  f:SetHeight(C.ROW_H)
  f:SetPoint("TOPLEFT", content, "TOPLEFT", 0, -(index - 1) * C.ROW_H)
  f.resalte = plana(f, "BACKGROUND", 0)
  f.resalte:SetAllPoints(f)
  pintar(f.resalte, "elegida")
  f.resalte:Hide()
  f.texto = UI.label(f, "texto", 12, "LEFT")
  f.texto:SetWordWrap(false)
  f.texto:SetPoint("LEFT", f, "LEFT", 6, 0)
  f.texto:SetPoint("RIGHT", f, "RIGHT", -26, 0)
  colorTexto(f.texto, "texto")

  local e = botonBase(f, function()
    Sell.toggleFavorite(panel, f.preset)
  end)
  e:SetSize(16, 16)
  e:SetPoint("RIGHT", f, "RIGHT", -6, 0)
  e.icono = e:CreateTexture(nil, "OVERLAY")
  e.icono:SetSize(12, 12)
  e.icono:SetPoint("CENTER", e, "CENTER", 0, 0)
  e.icono:SetTexture(C.ESTRELLA)
  e:Hide()
  e:SetScript("OnEnter", proteger(function(self)
    f.sobre = true
    Sell.paintStar(f)
    UI.tooltip(self, L.t("TRADE_TOGGLE_FAVORITE"))
  end))
  e:SetScript("OnLeave", proteger(function()
    UI.sinTooltip()
    f.sobre = UI.ratonSobre(f)
    Sell.paintStar(f)
  end))
  f.estrella = e

  f:SetScript("OnEnter", proteger(function(self)
    self.sobre = true
    Sell.paintStar(self)
  end))
  f:SetScript("OnLeave", proteger(function(self)
    self.sobre = UI.ratonSobre(self)
    Sell.paintStar(self)
  end))
  panel.presetRows[index] = f
  return f
end

function Sell.paintPresets(panel)
  if not panel or not panel.presetScroll then return end
  local saved = UI.presets(false)
  local list = saved and saved[panel.favoritesOnly and "favorites" or "recent"] or {}
  local width = max(1, panel.presetScroll.contenido:GetWidth() or 200)
  local count = 0
  for _, preset in ipairs(list) do
    if type(preset) == "table" and type(preset.id) == "string" and type(preset.routes) == "table" then
      count = count + 1
      local f = panel.presetRows[count] or Sell.createPresetRow(panel, count)
      f:SetWidth(width)
      f.preset = preset
      f.texto:SetText(UI.presetLabel(preset))
      f.favorita = Sell.isFavorite(preset.id)
      f.sobre = f:IsShown() and UI.ratonSobre(f)
      f:Show()
      Sell.paintStar(f)
    end
  end
  for i = count + 1, #panel.presetRows do
    panel.presetRows[i].sobre = false
    panel.presetRows[i]:Hide()
  end
  panel.presetEmpty:SetText(L.t(panel.favoritesOnly and "SUBASTA_PRESETS_EMPTY_FAV" or "SUBASTA_PRESETS_EMPTY_RECENT"))
  panel.presetEmpty:SetShown(count == 0)
  panel.presetScroll:ponerAlto(count * C.ROW_H)
end

function Sell.refreshBags()
  if not sell or not sell:IsVisible() then return end
  local rows = {}
  for _, row in ipairs(Orders.deBolsas()) do
    local operation = row.operation
    if operation and row.others and #row.others > 0 then
      operation = operation .. " +" .. #row.others
    end
    rows[#rows + 1] = {
      clave = row.id, noMarca = operation == nil, name = row.name, count = row.count,
      operation = operation, calidad = row.calidad, icono = row.icono, enlace = row.enlace, item = row.item,
    }
  end
  sell.bags:poner(rows)
  sell.postBags:ponerApagado(next(sell.bags:marcadas()) == nil)
  UI.paintOrder(sell)
end

function Sell.findRow(task, id)
  if not task or id == nil then return nil end
  for _, r in ipairs(task.rows) do
    if r.id == id then return r end
  end
end

function Sell.paintInspector(panel)
  local task, activeRow, waiting = Orders.estado()
  if not task or task.mode ~= "post" then return end
  local row = Sell.findRow(task, panel.inspectedID) or activeRow or task.rows[1]
  panel.inspectedRow = row
  if not row then
    panel.inspectIcon:Hide()
    panel.inspectEditOp:Hide()
    panel.inspectTitle:SetText(L.t("SUBASTA_INSPECT_EMPTY"))
    colorTexto(panel.inspectTitle, "apagado")
    panel.inspectOpVal:SetText("—")
    panel.inspectDurVal:SetText("—")
    panel.inspectBuyVal:SetText("—")
    panel.inspectQtyVal:SetText("—")
    panel.inspectDepVal:SetText("—")
    panel.inspectVerdict:SetText(L.t("SUBASTA_INSPECT_EMPTY"))
    colorTexto(panel.inspectVerdict, "apagado")
    panel.ladder:poner({})
    return
  end
  panel.inspectIcon:SetTexture(row.icono or C.ICONO_DESCONOCIDO)
  panel.inspectIcon:Show()
  panel.inspectTitle:SetText("|cff" .. UI.calidadHex(row.calidad) .. tostring(row.name or ""):gsub("|", "") .. "|r")
  colorTexto(panel.inspectTitle, "texto")
  panel.inspectEditOp:SetShown(row.operation ~= nil)
  panel.inspectOpVal:SetText(row.operation or "—")
  local draft = row.draft
  panel.inspectDurVal:SetText(draft and draft.horas and L.t("SUBASTA_INSPECT_HOURS", draft.horas) or "—")
  local quote = row == activeRow and Orders.postQuote(row) or nil
  local qty = quote and quote.quantity or row.remaining or (draft and draft.unidades)
  if draft and draft.publicar and draft.precioUnidad then
    local total = draft.precioUnidad * (qty or 1)
    panel.inspectBuyVal:SetText(UI.gold(draft.precioUnidad) .. "  (" .. UI.gold(total) .. ")")
    panel.inspectQtyVal:SetText(tostring(qty or 0))
  else
    panel.inspectBuyVal:SetText("—")
    panel.inspectQtyVal:SetText("—")
  end
  panel.inspectDepVal:SetText(quote and quote.deposit ~= nil and UI.gold(quote.deposit) or "—")
  local verdictText, verdictColor = UI.veredictoPost(row, task, activeRow, waiting)
  panel.inspectVerdict:SetText(verdictText)
  colorTexto(panel.inspectVerdict, verdictColor or "texto")
  panel.ladder:poner(UI.construirEscalera(row))
end

function Sell.anchorActionButtons(panel, mode)
  local pageW = max(800, panel:GetWidth() or 830)
  panel.action:ClearAllPoints()
  panel.skip:ClearAllPoints()
  if mode == "post" then
    local innerW = max(500, pageW - 2 * C.PAD)
    local leftW = floor((innerW - 10) * 0.45)
    local rightW = innerW - 10 - leftW
    local skipW = max(88, floor((rightW - C.GAP) * 0.34))
    local actW = max(120, rightW - C.GAP - skipW)
    panel.action:SetSize(actW, C.BTN_H)
    panel.skip:SetSize(skipW, C.BTN_H)
    panel.action:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -C.PAD, C.BOT)
    panel.skip:SetPoint("RIGHT", panel.action, "LEFT", -C.GAP, 0)
    panel.action:Show()
    panel.skip:Show()
  elseif mode == "cancel" then
    panel.action:SetSize(130, C.BTN_H)
    panel.skip:SetSize(88, C.BTN_H)
    panel.action:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -C.PAD, C.BOT)
    panel.skip:SetPoint("RIGHT", panel.action, "LEFT", -C.GAP, 0)
    panel.action:Show()
    panel.skip:Show()
  else
    panel.action:Hide()
    panel.skip:Hide()
  end
end

function Sell.layout(panel)
  if not panel or not panel.vistaInicio then return end
  local pageW = max(800, panel:GetWidth() or 830)
  local colW = max(260, pageW - C.COL_X - C.COL_R)
  panel.presetTabs:SetWidth(colW)
  local onTabsSize = panel.presetTabs:GetScript("OnSizeChanged")
  if onTabsSize then onTabsSize(panel.presetTabs, colW, panel.presetTabs:GetHeight()) end
  panel.presetBox:SetWidth(colW)
  panel.presetScroll.contenido:SetWidth(max(1, colW - 4))
  Sell.paintPresets(panel)

  -- Post Scan split panes
  local innerW = max(500, pageW - 2 * C.PAD)
  local leftW = floor((innerW - 10) * 0.45)
  local rightX = C.PAD + leftW + 10
  local rightW = innerW - 10 - leftW
  panel.queue:SetWidth(leftW)
  panel.postBar:SetWidth(max(80, leftW - C.BAR_H - 6))
  panel.inspectHeader:ClearAllPoints()
  panel.inspectHeader:SetPoint("TOPLEFT", panel.vistaPost, "TOPLEFT", rightX, -38)
  panel.inspectHeader:SetSize(rightW, 24)
  panel.inspectCard:ClearAllPoints()
  panel.inspectCard:SetPoint("TOPLEFT", panel.vistaPost, "TOPLEFT", rightX, -68)
  panel.inspectCard:SetSize(rightW, C.CARD_H)
  local midX = floor(rightW * 0.56)
  panel.inspectDurLbl:ClearAllPoints()
  panel.inspectDurLbl:SetPoint("TOPLEFT", panel.inspectCard, "TOPLEFT", midX, -8)
  panel.inspectQtyLbl:ClearAllPoints()
  panel.inspectQtyLbl:SetPoint("TOPLEFT", panel.inspectCard, "TOPLEFT", midX, -26)
  panel.ladder:ClearAllPoints()
  panel.ladder:SetPoint("TOPLEFT", panel.vistaPost, "TOPLEFT", rightX, -(68 + C.CARD_H + 8))
  panel.ladder:SetPoint("BOTTOMRIGHT", panel.vistaPost, "BOTTOMRIGHT", -C.PAD, C.BOT + C.BTN_H + C.GAP)

  -- Cancel Scan tabs & bar
  panel.cancelTabs:SetWidth(innerW)
  local onCancelTabsSize = panel.cancelTabs:GetScript("OnSizeChanged")
  if onCancelTabsSize then onCancelTabsSize(panel.cancelTabs, innerW, panel.cancelTabs:GetHeight()) end

  local task = Orders.estado()
  Sell.anchorActionButtons(panel, task and task.mode or nil)
end

function Sell.paintProgress(bar, pauseBtn, task, mode)
  local scanning = task.phase == "scan"
  local paused = Orders.pausado()
  Theme.icono(pauseBtn.icono, (scanning and not paused) and "pausa" or "seguir")
  pauseBtn:ponerApagado(not scanning)
  if scanning then
    local total = max(1, #task.jobs)
    local text = paused and L.t("SUBASTA_SCAN_PAUSED", task.scanned, #task.jobs)
      or L.t("TRADE_SCAN_PROGRESS", task.scanned, #task.jobs)
    bar:poner(task.scanned / total, text)
  else
    local total = #task.rows
    if task.index > total or total == 0 then
      bar:poner(1, L.t(mode == "post" and "SUBASTA_SCAN_DONE_POST" or "SUBASTA_SCAN_DONE_CANCEL"))
    else
      local key = mode == "post" and "SUBASTA_POST_PROGRESS" or "SUBASTA_CANCEL_PROGRESS"
      bar:poner((task.index - 1) / max(1, total), L.t(key, task.index, total))
    end
  end
end

function Sell.paintPostView(panel, task, activeRow)
  local rows, postCount, skipCount, potential = {}, 0, 0, 0
  for _, row in ipairs(task.rows) do
    local draft = row.draft
    local postable = draft and draft.publicar == true and row.result ~= "skipped"
    if postable then
      postCount = postCount + 1
      potential = potential + (draft.precioUnidad or 0) * (row.remaining or draft.unidades or 0)
    else
      skipCount = skipCount + 1
    end
    local qty = row.remaining or (draft and draft.unidades)
    rows[#rows + 1] = {
      clave = row.id, id = row.id, item = row.item, name = row.name,
      calidad = row.calidad, icono = row.icono, enlace = row.enlace,
      precioUnidad = draft and draft.publicar and draft.precioUnidad or nil,
      qty = qty, dot = UI.postDot(row), sourceRow = row,
    }
  end
  panel.postSummary:SetText(L.t("SUBASTA_POST_SUMMARY", postCount, skipCount, UI.gold(potential)))
  panel.syncingQueue = true
  panel.queue:poner(rows)
  panel.syncingQueue = false
  if panel.lastTask ~= task then
    panel.lastTask, panel.inspectedID, panel.lastQueueIndex = task, nil, nil
  end
  if panel.lastQueueIndex ~= task.index then
    panel.lastQueueIndex = task.index
    if activeRow then panel.inspectedID = activeRow.id end
  end
  if not Sell.findRow(task, panel.inspectedID) then
    panel.inspectedID = (activeRow and activeRow.id) or (task.rows[1] and task.rows[1].id)
  end
  Sell.paintProgress(panel.postBar, panel.postPause, task, "post")
  Sell.paintInspector(panel)
end

function Sell.paintCancelView(panel, task)
  local byID, cancelCount, keepCount = {}, 0, 0
  for _, row in ipairs(task.rows) do
    if row.auctionID then byID[row.auctionID] = row end
    if row.draft and row.draft.cancelar and row.result ~= "skipped" then
      cancelCount = cancelCount + 1
    else
      keepCount = keepCount + 1
    end
  end
  panel.cancelSummary:SetText(L.t("SUBASTA_CANCEL_SUMMARY", cancelCount, keepCount))
  local rows = {}
  if panel.cancelTab == 2 then
    for _, owned in ipairs(Owned.lista()) do
      if not owned.vendida and not owned.ida then
        local scanned = byID[owned.auctionID]
        local infoText, infoColor = "—", "apagado"
        if scanned then infoText, infoColor = UI.cancelInfo(scanned) end
        rows[#rows + 1] = {
          clave = owned.auctionID, item = owned.item, name = owned.nombre,
          calidad = owned.calidad, icono = SNF.API.iconoObjeto(owned.item), enlace = owned.itemLink,
          qty = owned.cantidad, mio = owned.precioUnidad,
          operation = scanned and scanned.operation or nil,
          masBarata = scanned and scanned.draft and scanned.draft.masBarata or nil,
          infoText = infoText, infoColor = infoColor,
          dot = scanned and UI.cancelDot(scanned) or UI.dot("apagado", false),
          inScan = scanned ~= nil,
        }
      end
    end
  else
    for _, row in ipairs(task.rows) do
      local infoText, infoColor = UI.cancelInfo(row)
      rows[#rows + 1] = {
        clave = row.id, item = row.item, name = row.name,
        calidad = row.calidad, icono = row.icono, enlace = row.enlace,
        qty = row.auction and row.auction.cantidad or 1,
        mio = (row.draft and row.draft.mio) or (row.auction and row.auction.precioUnidad),
        operation = row.operation,
        masBarata = row.draft and row.draft.masBarata or nil,
        infoText = infoText, infoColor = infoColor,
        dot = UI.cancelDot(row),
        inScan = true,
      }
    end
  end
  panel.syncingCancel = true
  panel.cancelTable:poner(rows)
  panel.syncingCancel = false
  panel.cancelRescan:ponerApagado(panel.lastScan == nil or task.phase == "scan" or UI.inCombat())
  Sell.paintProgress(panel.cancelBar, panel.cancelPause, task, "cancel")
end

function Sell.update()
  if not sell or not sell:IsVisible() then return end
  local task, activeRow = Orders.estado()
  local mode = task and task.mode or nil
  sell.vistaInicio:SetShown(mode == nil)
  sell.vistaPost:SetShown(mode == "post")
  sell.vistaCancel:SetShown(mode == "cancel")
  Sell.anchorActionButtons(sell, mode)
  if mode == "post" then
    Sell.paintPostView(sell, task, activeRow)
  elseif mode == "cancel" then
    Sell.paintCancelView(sell, task)
  else
    sell.lastTask, sell.inspectedID, sell.lastQueueIndex = nil, nil, nil
    Sell.paintScanButtons(sell)
  end
  UI.paintOrder(sell)
end

function Sell.buildIdleView(panel)
  local idle = CreateFrame("Frame", nil, panel)
  idle:SetAllPoints(panel)
  panel.vistaInicio = idle

  -- Left Panel (matching navegar.lua)
  local left = CreateFrame("Frame", nil, idle)
  left:SetPoint("TOPLEFT", idle, "TOPLEFT", C.PANEL_L, -C.PANEL_T)
  left:SetPoint("BOTTOMLEFT", idle, "BOTTOMLEFT", C.PANEL_L, C.PANEL_B)
  left:SetWidth(C.PANEL_W)
  local bg = plana(left, "BACKGROUND", 0)
  bg:SetAllPoints(left)
  pintar(bg, "secundario")
  panel.leftPanel = left

  local search = P.campo(left, {ancho = 165, lupa = true, placeholder = L.t("SUBASTA_NAV_BUSCAR_GRUPOS")})
  Theme.letra(search, "texto", 12)
  Theme.letra(search.marcador, "texto", 12)
  search:SetPoint("TOPLEFT", left, "TOPLEFT", 15, -14)
  local prevChanged = search:GetScript("OnTextChanged")
  search:SetScript("OnTextChanged", proteger(function(self, ...)
    if prevChanged then prevChanged(self, ...) end
    if panel.groupTree then panel.groupTree:filtrar(self:GetText()) end
  end))
  sinTecladoEnCombate(search)
  panel.groupSearch = search

  local sq = {lado = 16, tamanoIcono = 10}
  local collapse = P.botonCuadrado(left, "cerrado", function() panel.groupTree:abrirTodos(false) end, sq)
  collapse:SetPoint("RIGHT", left, "TOPRIGHT", -18, -25)
  UI.conTooltip(collapse, function() return L.t("SUBASTA_NAV_PLEGAR") end)
  local expand = P.botonCuadrado(left, "abierto", function() panel.groupTree:abrirTodos(true) end, sq)
  expand:SetPoint("RIGHT", collapse, "LEFT", -10, 0)
  UI.conTooltip(expand, function() return L.t("SUBASTA_NAV_DESPLEGAR") end)
  panel.collapseAll, panel.expandAll = collapse, expand

  local scanBtnOpts = {borde = true, ancho = 237, alto = C.BTN_H, letra = 13}
  local cancelScan = P.boton(left, L.t("SUBASTA_CANCEL_RUN"), function()
    local marks = UI.gruposMarcados()
    Sell.runPreset(panel, "cancel", marks)
  end, scanBtnOpts)
  cancelScan.texto:SetWordWrap(false)
  cancelScan:SetPoint("BOTTOMLEFT", left, "BOTTOMLEFT", 7, 7)
  local postScan = P.boton(left, L.t("SUBASTA_POST_RUN"), function()
    local marks = UI.gruposMarcados()
    Sell.runPreset(panel, "post", marks)
  end, scanBtnOpts)
  postScan.texto:SetWordWrap(false)
  postScan:SetPoint("BOTTOMLEFT", cancelScan, "TOPLEFT", 0, 6)
  local function scanTip()
    local _, count = UI.gruposMarcados()
    return count == 0 and L.t("SUBASTA_SCAN_NO_GROUPS") or L.t("SUBASTA_SCAN_GROUPS_COUNT", count)
  end
  UI.conTooltip(postScan, scanTip)
  UI.conTooltip(cancelScan, scanTip)
  panel.postScan, panel.cancelScan = postScan, cancelScan

  local tree = P.arbol(left, {
    raizFija = true, margen = 4, sangria = 12, nodos = UI.nodosArbol, relleno = "hundido",
    marcas = function(clave)
      if clave == "" then return false end
      local g = UI.gruposSubasta(false)
      return g ~= nil and g[clave] == true
    end,
    alElegir = function(clave) Sell.toggleGroup(panel, clave) end,
  })
  tree:SetPoint("TOPLEFT", left, "TOPLEFT", 7, -44)
  tree:SetPoint("BOTTOMRIGHT", left, "BOTTOMRIGHT", -7, 7 + C.BTN_H + 6 + C.BTN_H + 8)
  panel.groupTree, panel.groups = tree, tree

  -- Right Column
  local pTabs = P.pestanas(idle, {
    nombres = {L.t("TRADE_RECENT_SCANS"), L.t("TRADE_FAVORITE_SCANS")},
    alElegir = function(i)
      panel.favoritesOnly = i == 2
      Sell.paintPresets(panel)
    end,
  })
  pTabs:SetPoint("TOPLEFT", idle, "TOPLEFT", C.COL_X, -C.PANEL_T)
  panel.presetTabs = pTabs

  local pBox = CreateFrame("Frame", nil, idle)
  pBox:SetPoint("TOPLEFT", pTabs, "BOTTOMLEFT", 0, -4)
  pBox:SetHeight(C.PRESET_H)
  Theme.panel(pBox, "hundido", {borde = true})
  panel.presetBox = pBox

  local pScroll = P.desplazable(pBox)
  pScroll:SetPoint("TOPLEFT", pBox, "TOPLEFT", 2, -2)
  pScroll:SetPoint("BOTTOMRIGHT", pBox, "BOTTOMRIGHT", -2, 2)
  panel.presetScroll, panel.presetRows = pScroll, {}

  local pEmpty = UI.label(pBox, "texto", 12, "LEFT")
  pEmpty:SetPoint("LEFT", pBox, "TOPLEFT", 8, -14)
  colorTexto(pEmpty, "apagado")
  panel.presetEmpty = pEmpty

  local heading = UI.label(idle, "titulo", 14, "CENTER")
  heading:SetPoint("TOPLEFT", pBox, "BOTTOMLEFT", 0, -8)
  heading:SetPoint("TOPRIGHT", pBox, "BOTTOMRIGHT", 0, -8)
  heading:SetHeight(20)
  heading:SetText(L.t("SUBASTA_POST_BAGS_TITLE"))
  colorTexto(heading, "texto")
  panel.bagsHeading = heading

  local postBags = P.boton(idle, L.t("SUBASTA_POST_SELECTED"), function()
    local marks = panel.bags:marcadas()
    if next(marks) then
      Orders.escanear("post", function(row) return marks[row.id] == true end)
    end
  end, {borde = true, ancho = 200, alto = C.BTN_H})
  postBags:SetPoint("BOTTOMLEFT", idle, "BOTTOMLEFT", C.COL_X, C.PANEL_B)
  postBags:ponerApagado(true)
  panel.postBags = postBags

  local clearBags = P.enlace(idle, L.t("SUBASTA_CLEAR_ALL"), function() panel.bags:marcarTodo(false) end)
  clearBags:SetPoint("RIGHT", idle, "BOTTOMRIGHT", -C.COL_R, C.PANEL_B + C.BTN_H / 2)
  local markBags = P.enlace(idle, L.t("SUBASTA_MARK_ALL"), function() panel.bags:marcarTodo(true) end)
  markBags:SetPoint("RIGHT", clearBags, "LEFT", -14, 0)
  panel.markAllBags, panel.clearAllBags = markBags, clearBags

  panel.bagCols = {
    UI.column("item", "TRADE_ITEM", {flex = 2.2, valor = function(r) return r.name end,
      pintar = function(cell, r) cell.texto:SetText(UI.textoObjeto(r.name, r.calidad, r.icono)) end}),
    UI.column("count", "SUBASTA_RES_COL_CTD", {ancho = 52, justificado = "RIGHT",
      valor = function(r) return r.count end}),
    UI.column("operation", "SUBASTA_COL_AUCTION_OP", {flex = 1.2,
      valor = function(r) return r.operation or "—" end,
      pintar = function(cell, r)
        cell.texto:SetText(r.operation or "—")
        colorTexto(cell.texto, r.operation and "texto" or "apagado")
      end}),
  }
  local bags = P.tabla(idle, {
    marcar = true, menu = true, menuIzquierda = true, borde = true,
    objeto = function(r) return r.enlace, r.item end,
    alEntrar = UI.alEntrarObjeto, alSalir = UI.alSalirObjeto,
    columnas = panel.bagCols,
    totales = function(_, marks)
      postBags:ponerApagado(next(marks) == nil)
      return nil
    end,
  })
  bags:SetPoint("TOPLEFT", heading, "BOTTOMLEFT", 0, -4)
  bags:SetPoint("BOTTOMRIGHT", idle, "BOTTOMRIGHT", -C.COL_R, C.PANEL_B + C.BTN_H + C.GAP)
  panel.bags = bags
end

function Sell.buildPostView(panel)
  local view = CreateFrame("Frame", nil, panel)
  view:SetAllPoints(panel)
  view:Hide()
  panel.vistaPost = view

  local exitBtn = UI.botonSalir(view, function() Orders.parar() end)
  exitBtn:SetPoint("TOPLEFT", view, "TOPLEFT", C.PAD, -C.TOP)
  panel.postExit = exitBtn

  local banner = CreateFrame("Frame", nil, view)
  banner:SetHeight(C.ROW_H)
  banner:SetPoint("TOPLEFT", exitBtn, "TOPRIGHT", C.GAP, 0)
  banner:SetPoint("TOPRIGHT", view, "TOPRIGHT", -C.PAD, -C.TOP)
  Theme.panel(banner, "secundario", {borde = true})
  local summary = UI.label(banner, "tabla", 12, "LEFT")
  summary:SetPoint("LEFT", banner, "LEFT", 8, 0)
  summary:SetPoint("RIGHT", banner, "RIGHT", -8, 0)
  summary:SetWordWrap(false)
  colorTexto(summary, "texto")
  panel.postBanner, panel.postSummary = banner, summary

  panel.queueCols = {
    UI.column("item", "TRADE_ITEM", {flex = 2.4, valor = function(r) return r.name end,
      pintar = function(cell, r)
        local qty = (r.qty and r.qty > 0) and (" |cff" .. Theme.hex("textoPestana") .. "(×" .. r.qty .. ")|r") or ""
        cell.texto:SetText(UI.textoObjeto(r.name, r.calidad, r.icono, r.dot, qty))
      end}),
    UI.column("buyout", "SUBASTA_COL_YOUR_BUYOUT", {ancho = 102, justificado = "RIGHT",
      valor = function(r) return r.precioUnidad end,
      pintar = function(cell, r) cell.texto:SetText(UI.gold(r.precioUnidad)) end}),
  }
  local queue = P.tabla(view, {
    elegir = true, borde = true, columnas = panel.queueCols,
    alEntrar = UI.alEntrarObjeto, alSalir = UI.alSalirObjeto,
    totales = function(_, marks)
      if panel.syncingQueue then return nil end
      local id = next(marks)
      if not id then return nil end
      panel.inspectedID = id
      local task = Orders.estado()
      local row = Sell.findRow(task, id)
      if task and task.phase == "ready" and row and not row.blocked and row.result ~= "posted" and row.result ~= "cancelled" then
        Orders.seleccionar(id)
      else
        Sell.paintInspector(panel)
      end
      return nil
    end,
  })
  UI.envolverClicObjeto(queue)
  queue:SetPoint("TOPLEFT", view, "TOPLEFT", C.PAD, -38)
  queue:SetPoint("BOTTOMLEFT", view, "BOTTOMLEFT", C.PAD, C.BOT + C.BTN_H + C.GAP)
  panel.queue = queue

  local pause = P.botonCuadrado(view, "pausa", function() Orders.pausar() end, {lado = C.BAR_H, tamanoIcono = 12})
  pause:SetPoint("BOTTOMLEFT", view, "BOTTOMLEFT", C.PAD, C.BOT + 1)
  UI.conTooltip(pause, function() return L.t("SUBASTA_SCAN_PAUSE_TIP") end)
  panel.postPause = pause

  local bar = UI.barraProgreso(view)
  bar:SetPoint("LEFT", pause, "RIGHT", 6, 0)
  panel.postBar = bar

  -- Right Inspector Header
  local hdr = CreateFrame("Frame", nil, view)
  hdr:EnableMouse(true)
  hdr:SetScript("OnEnter", proteger(function(self)
    local r = panel.inspectedRow
    if r then UI.alEntrarObjeto({item = r.item, enlace = r.enlace, clave = r.id}, self) end
  end))
  hdr:SetScript("OnLeave", proteger(function(self) UI.alSalirObjeto(self) end))
  local ic = hdr:CreateTexture(nil, "ARTWORK")
  ic:SetSize(18, 18)
  ic:SetPoint("LEFT", hdr, "LEFT", 0, 0)
  local editOp = P.enlace(hdr, L.t("SUBASTA_EDIT_OP"), function()
    local r = panel.inspectedRow
    if not (r and r.operation) then return end
    if SNF.Principal and SNF.Principal.abrir then SNF.Principal.abrir("operaciones") end
    if SNF.PrincipalOperaciones and SNF.PrincipalOperaciones.abrir then
      SNF.PrincipalOperaciones.abrir("subasta", r.operation)
    end
  end)
  editOp:SetPoint("RIGHT", hdr, "RIGHT", 0, 0)
  local title = UI.label(hdr, "titulo", 14, "LEFT")
  title:SetWordWrap(false)
  title:SetPoint("LEFT", ic, "RIGHT", 6, 0)
  title:SetPoint("RIGHT", editOp, "LEFT", -8, 0)
  panel.inspectHeader, panel.inspectIcon, panel.inspectEditOp, panel.inspectTitle = hdr, ic, editOp, title

  -- Formula Summary Card
  local card = CreateFrame("Frame", nil, view)
  Theme.panel(card, "secundario", {borde = true})
  panel.inspectCard = card

  local function pair(y, key)
    local lbl = UI.label(card, "texto", 12, "LEFT")
    lbl:SetPoint("TOPLEFT", card, "TOPLEFT", 10, y)
    colorTexto(lbl, "apagado")
    lbl:SetText(L.t(key))
    local val = UI.label(card, "tablaNegrita", 12, "LEFT")
    val:SetPoint("LEFT", lbl, "RIGHT", 6, 0)
    val:SetWordWrap(false)
    colorTexto(val, "texto")
    return lbl, val
  end
  panel.inspectOpLbl, panel.inspectOpVal = pair(-8, "SUBASTA_INSPECT_OP")
  panel.inspectBuyLbl, panel.inspectBuyVal = pair(-26, "SUBASTA_INSPECT_BUYOUT")
  panel.inspectDepLbl, panel.inspectDepVal = pair(-44, "SUBASTA_INSPECT_DEPOSIT")
  panel.inspectDurLbl, panel.inspectDurVal = pair(-8, "SUBASTA_INSPECT_DURATION")
  panel.inspectQtyLbl, panel.inspectQtyVal = pair(-26, "SUBASTA_INSPECT_QTY")
  panel.inspectOpVal:SetPoint("RIGHT", panel.inspectDurLbl, "LEFT", -8, 0)
  panel.inspectBuyVal:SetPoint("RIGHT", panel.inspectQtyLbl, "LEFT", -8, 0)
  panel.inspectDurVal:SetPoint("RIGHT", card, "RIGHT", -10, 0)
  panel.inspectQtyVal:SetPoint("RIGHT", card, "RIGHT", -10, 0)
  panel.inspectDepVal:SetPoint("RIGHT", card, "RIGHT", -10, 0)

  local sep = plana(card, "ARTWORK", 0)
  sep:SetHeight(1)
  sep:SetPoint("TOPLEFT", card, "TOPLEFT", 8, -64)
  sep:SetPoint("TOPRIGHT", card, "TOPRIGHT", -8, -64)
  local bc = Theme.color("borde")
  sep:SetVertexColor(bc[1], bc[2], bc[3], 0.5)

  local verdict = UI.label(card, "texto", 12, "LEFT")
  verdict:SetPoint("TOPLEFT", card, "TOPLEFT", 10, -70)
  verdict:SetPoint("BOTTOMRIGHT", card, "BOTTOMRIGHT", -10, 6)
  verdict:SetWordWrap(true)
  panel.inspectVerdict = verdict

  panel.ladderCols = {
    UI.column("price", "SUBASTA_COL_UNIT_PRICE", {flex = 1.8,
      valor = function(r) return r.label end,
      pintar = function(cell, r)
        cell.texto:SetText(r.label or "")
        colorTexto(cell.texto, r.color or "texto")
      end}),
    UI.column("qty", "SUBASTA_RES_COL_CTD", {ancho = 68, justificado = "RIGHT",
      valor = function(r) return r.qty end,
      pintar = function(cell, r)
        cell.texto:SetText(r.qty ~= nil and tostring(r.qty) or "")
        colorTexto(cell.texto, r.color or "texto")
      end}),
  }
  panel.ladder = P.tabla(view, {borde = true, columnas = panel.ladderCols})
end

function Sell.buildCancelView(panel)
  local view = CreateFrame("Frame", nil, panel)
  view:SetAllPoints(panel)
  view:Hide()
  panel.vistaCancel = view

  local exitBtn = UI.botonSalir(view, function() Orders.parar() end)
  exitBtn:SetPoint("TOPLEFT", view, "TOPLEFT", C.PAD, -C.TOP)
  panel.cancelExit = exitBtn

  local banner = CreateFrame("Frame", nil, view)
  banner:SetHeight(C.ROW_H)
  banner:SetPoint("TOPLEFT", exitBtn, "TOPRIGHT", C.GAP, 0)
  banner:SetPoint("TOPRIGHT", view, "TOPRIGHT", -C.PAD, -C.TOP)
  Theme.panel(banner, "secundario", {borde = true})
  local summary = UI.label(banner, "tabla", 12, "LEFT")
  summary:SetPoint("LEFT", banner, "LEFT", 8, 0)
  summary:SetPoint("RIGHT", banner, "RIGHT", -8, 0)
  summary:SetWordWrap(false)
  colorTexto(summary, "texto")
  panel.cancelBanner, panel.cancelSummary = banner, summary

  panel.cancelTab = 1
  local cTabs = P.pestanas(view, {
    nombres = {L.t("SUBASTA_CANCEL_TAB_LOG"), L.t("SUBASTA_CANCEL_TAB_ALL")},
    alElegir = function(i)
      panel.cancelTab = i
      Sell.update()
    end,
  })
  cTabs:SetPoint("TOPLEFT", view, "TOPLEFT", C.PAD, -36)
  panel.cancelTabs = cTabs

  panel.cancelCols = {
    UI.column("item", "TRADE_ITEM", {flex = 2.3, valor = function(r) return r.name end,
      pintar = function(cell, r)
        local qty = (r.qty and r.qty > 1) and (" |cff" .. Theme.hex("textoPestana") .. "(×" .. r.qty .. ")|r") or ""
        cell.texto:SetText(UI.textoObjeto(r.name, r.calidad, r.icono, r.dot, qty))
      end}),
    UI.column("buyout", "SUBASTA_COL_YOUR_BUYOUT", {ancho = 96, justificado = "RIGHT",
      valor = function(r) return r.mio end,
      pintar = function(cell, r) cell.texto:SetText(UI.gold(r.mio)) end}),
    UI.column("operation", "TRADE_OPERATION", {flex = 1.0, valor = function(r) return r.operation or "—" end}),
    UI.column("cheapest", "SUBASTA_COL_COMPETITOR", {ancho = 96, justificado = "RIGHT",
      valor = function(r) return r.masBarata end,
      pintar = function(cell, r) cell.texto:SetText(UI.gold(r.masBarata)) end}),
    UI.column("info", "SUBASTA_COL_INFO", {flex = 2.2, valor = function(r) return r.infoText end,
      pintar = function(cell, r)
        cell.texto:SetText(r.infoText or "")
        colorTexto(cell.texto, r.infoColor or "texto")
      end}),
  }
  local tbl = P.tabla(view, {
    elegir = true, borde = true, columnas = panel.cancelCols,
    alEntrar = UI.alEntrarObjeto, alSalir = UI.alSalirObjeto,
    totales = function(_, marks)
      if panel.syncingCancel then return nil end
      local id = next(marks)
      if id ~= nil then Orders.seleccionar(id) end
      return nil
    end,
  })
  UI.envolverClicObjeto(tbl)
  tbl:SetPoint("TOPLEFT", view, "TOPLEFT", C.PAD, -70)
  tbl:SetPoint("BOTTOMRIGHT", view, "BOTTOMRIGHT", -C.PAD, C.BOT + C.BTN_H + C.GAP)
  panel.cancelTable = tbl

  local pause = P.botonCuadrado(view, "pausa", function() Orders.pausar() end, {lado = C.BAR_H, tamanoIcono = 12})
  pause:SetPoint("BOTTOMLEFT", view, "BOTTOMLEFT", C.PAD, C.BOT + 1)
  UI.conTooltip(pause, function() return L.t("SUBASTA_SCAN_PAUSE_TIP") end)
  panel.cancelPause = pause

  local rescan = P.boton(view, L.t("SUBASTA_CANCEL_RESCAN"), function()
    if panel.lastScan then Sell.runPreset(panel, "cancel", panel.lastScan.marks) end
  end, {borde = true, ancho = 132, alto = C.BTN_H})
  rescan:SetPoint("BOTTOMRIGHT", view, "BOTTOMRIGHT", -(C.PAD + 130 + C.GAP + 88 + C.GAP), C.BOT)
  panel.cancelRescan = rescan

  local bar = UI.barraProgreso(view)
  bar:SetPoint("LEFT", pause, "RIGHT", 6, 0)
  bar:SetPoint("RIGHT", rescan, "LEFT", -C.GAP, 0)
  panel.cancelBar = bar
end

function Sell.create(panel)
  sell = panel
  panel.kind = "sell"
  Sell.buildIdleView(panel)
  Sell.buildPostView(panel)
  Sell.buildCancelView(panel)

  local action = P.boton(panel, L.t("TRADE_POST_DEFAULT"), function()
    if panel.actionQuote then Orders.confirmAction(panel.actionQuote) end
  end, {borde = true, alto = C.BTN_H})
  action:SetScript("OnDoubleClick", function() end)
  action:ponerApagado(true)
  action:Hide()
  panel.action = action

  local skip = P.boton(panel, L.t("TRADE_SKIP"), function() Orders.omitir() end, {borde = true, alto = C.BTN_H})
  skip:Hide()
  panel.skip = skip

  local prevSize = panel:GetScript("OnSizeChanged")
  panel:SetScript("OnSizeChanged", proteger(function(self, ...)
    if prevSize then prevSize(self, ...) end
    Sell.layout(self)
  end))
  Sell.layout(panel)
end

function Sell.idioma()
  if not sell then return end
  sell.groupSearch.marcador:SetText(L.t("SUBASTA_NAV_BUSCAR_GRUPOS"))
  sell.postScan:ponerTexto(L.t("SUBASTA_POST_RUN"))
  sell.cancelScan:ponerTexto(L.t("SUBASTA_CANCEL_RUN"))
  sell.presetTabs.pestanas[1].texto:SetText(L.t("TRADE_RECENT_SCANS"))
  sell.presetTabs.pestanas[2].texto:SetText(L.t("TRADE_FAVORITE_SCANS"))
  sell.bagsHeading:SetText(L.t("SUBASTA_POST_BAGS_TITLE"))
  sell.postBags:ponerTexto(L.t("SUBASTA_POST_SELECTED"))
  sell.markAllBags:ponerTexto(L.t("SUBASTA_MARK_ALL"))
  sell.clearAllBags:ponerTexto(L.t("SUBASTA_CLEAR_ALL"))
  sell.postExit:ponerTexto(L.t("SUBASTA_RES_SALIR"))
  sell.cancelExit:ponerTexto(L.t("SUBASTA_RES_SALIR"))
  sell.inspectEditOp:ponerTexto(L.t("SUBASTA_EDIT_OP"))
  sell.inspectOpLbl:SetText(L.t("SUBASTA_INSPECT_OP"))
  sell.inspectBuyLbl:SetText(L.t("SUBASTA_INSPECT_BUYOUT"))
  sell.inspectDepLbl:SetText(L.t("SUBASTA_INSPECT_DEPOSIT"))
  sell.inspectDurLbl:SetText(L.t("SUBASTA_INSPECT_DURATION"))
  sell.inspectQtyLbl:SetText(L.t("SUBASTA_INSPECT_QTY"))
  sell.cancelTabs.pestanas[1].texto:SetText(L.t("SUBASTA_CANCEL_TAB_LOG"))
  sell.cancelTabs.pestanas[2].texto:SetText(L.t("SUBASTA_CANCEL_TAB_ALL"))
  sell.cancelRescan:ponerTexto(L.t("SUBASTA_CANCEL_RESCAN"))
  UI.actualizarCabeceras(sell.bags, sell.bagCols)
  UI.actualizarCabeceras(sell.queue, sell.queueCols)
  UI.actualizarCabeceras(sell.ladder, sell.ladderCols)
  UI.actualizarCabeceras(sell.cancelTable, sell.cancelCols)
  sell.groupTree:refrescar()
  Sell.paintPresets(sell)
  if sell:IsVisible() then Sell.show() end
end

function Sell.show()
  sell.groupTree:refrescar()
  Sell.layout(sell)
  Sell.paintPresets(sell)
  Sell.refreshBags()
  SNF.Eventos.escuchar("BAG_UPDATE_DELAYED", Sell.refreshBags)
  Sell.update()
end

---------------------------------------------------------------------------------------------------
-- Mis Subastas (My Auctions) Tab
---------------------------------------------------------------------------------------------------

function Mine.groupOptions()
  local list = {{"\001", L.t("TRADE_ALL_GROUPS")}, {"", UI.groupTitle("")}}
  for _, route in ipairs(SNF.Arbol.ordenadas()) do
    list[#list + 1] = {route, UI.groupTitle(route)}
  end
  return list
end

function Mine.refreshGroupOptions(panel)
  local fresh = Mine.groupOptions()
  local opts = panel.groupOptions
  for i = #opts, 1, -1 do opts[i] = nil end
  for i, entry in ipairs(fresh) do opts[i] = entry end
  panel.durationOptions[1][2] = L.t("TRADE_ALL_DURATIONS")
  panel.durationOptions[2][2] = L.t("TRADE_SHORT_DURATION")
  panel.durationOptions[3][2] = L.t("TRADE_MEDIUM_DURATION")
  panel.durationOptions[4][2] = L.t("TRADE_LONG_DURATION")
  panel.groupDrop:refrescar()
  panel.durationDrop:refrescar()
end

function Mine.layout(panel)
  if not panel or not panel.search then return end
  local pageW = max(800, panel:GetWidth() or 830)
  local searchW = max(140, pageW - 2 * C.PAD - 160 - 190 - 96 - 3 * C.GAP)
  panel.search:SetWidth(searchW)
end

function Mine.update()
  if not mine or not mine:IsVisible() then return end
  local search = string.lower(mine.search:GetText() or "")
  local rows = {}
  for _, row in ipairs(Owned.lista()) do
    local name = string.lower(row.nombre or "")
    local route = string.lower(row.ruta or "")
    if (search == "" or string.find(name, search, 1, true) or string.find(route, search, 1, true)) and
        (not mine.soldOnly or row.vendida) and (not mine.hideBids or not row.conPuja) and
        (not mine.bidsOnly or row.conPuja) and (not mine.duration or UI.durationBand(row.tiempo) == mine.duration) and
        (not mine.filterRoute or UI.selectedGroup({[mine.filterRoute] = true}, row.ruta)) then
      row.clave = row.auctionID
      row.icono = SNF.API.iconoObjeto(row.item)
      row.enlace = row.itemLink
      rows[#rows + 1] = row
    end
  end
  mine.list:poner(rows)
  local totals = Owned.totales()
  local state = Owned.estado()
  if state ~= "lista" then
    mine.totals:SetText(L.t(state == "fallo" and "TRADE_OWNED_FAILED" or "TRADE_OWNED_LOADING"))
  else
    mine.totals:SetText(L.t("SUBASTA_MIS_TOTALS_BAR",
      totals.vendidas, UI.gold(totals.cobreVendidas), totals.publicadas, UI.gold(totals.cobrePublicadas)))
  end
  UI.paintOrder(mine)
end

function Mine.clearFilters(panel)
  panel.duration = nil
  panel.filterRoute = nil
  panel.soldOnly = false
  panel.hideBids = false
  panel.bidsOnly = false
  panel.search:SetText("")
  panel.durationDrop:refrescar()
  panel.groupDrop:refrescar()
  panel.hideBidsCheck:refrescar()
  panel.onlyBids:refrescar()
  panel.soldCheck:refrescar()
  Mine.update()
end

function Mine.create(panel)
  mine = panel
  panel.kind = "mine"

  panel.durationOptions = {
    {"all", L.t("TRADE_ALL_DURATIONS")}, {"short", L.t("TRADE_SHORT_DURATION")},
    {"medium", L.t("TRADE_MEDIUM_DURATION")}, {"long", L.t("TRADE_LONG_DURATION")},
  }
  local durationDrop = P.desplegable(panel, {
    ancho = 160, opciones = panel.durationOptions,
    get = function() return panel.duration or "all" end,
    set = function(value) panel.duration = value ~= "all" and value or nil; Mine.update() end,
  })
  durationDrop:SetPoint("TOPLEFT", panel, "TOPLEFT", C.PAD, -10)
  panel.durationDrop = durationDrop

  panel.groupOptions = Mine.groupOptions()
  local groupDrop = P.desplegable(panel, {
    ancho = 190, opciones = panel.groupOptions,
    get = function() return panel.filterRoute or "\001" end,
    set = function(value) panel.filterRoute = value ~= "\001" and value or nil; Mine.update() end,
  })
  groupDrop:SetPoint("LEFT", durationDrop, "RIGHT", C.GAP, 0)
  panel.groupDrop = groupDrop

  local reload = P.boton(panel, L.t("TRADE_REFRESH"), function() Owned.pedir() end, {ancho = 96, alto = 22, borde = true})
  reload:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -C.PAD, -10)
  panel.reload = reload

  local search = P.campo(panel, {ancho = 200, lupa = true, placeholder = L.t("SUBASTA_MIS_FILTER_KEYWORD")})
  search:SetPoint("LEFT", groupDrop, "RIGHT", C.GAP, 0)
  search:HookScript("OnTextChanged", proteger(Mine.update))
  sinTecladoEnCombate(search)
  panel.search = search

  -- Row 2
  local hideBids = P.casilla(panel, L.t("TRADE_HIDE_BIDS"), function() return panel.hideBids end, function(value)
    panel.hideBids = value
    if value then panel.bidsOnly = false end
    panel.onlyBids:refrescar()
    Mine.update()
  end)
  hideBids:SetPoint("TOPLEFT", durationDrop, "BOTTOMLEFT", 0, -10)
  panel.hideBidsCheck = hideBids

  local onlyBids = P.casilla(panel, L.t("TRADE_ONLY_BIDS"), function() return panel.bidsOnly end, function(value)
    panel.bidsOnly = value
    if value then panel.hideBids = false end
    hideBids:refrescar()
    Mine.update()
  end)
  onlyBids:SetPoint("LEFT", hideBids, "RIGHT", 16, 0)
  panel.onlyBids = onlyBids

  local sold = P.casilla(panel, L.t("TRADE_SOLD_ONLY"), function() return panel.soldOnly end, function(value)
    panel.soldOnly = value
    Mine.update()
  end)
  sold:SetPoint("LEFT", onlyBids, "RIGHT", 16, 0)
  panel.soldCheck = sold

  local clearLink = P.enlace(panel, L.t("SUBASTA_MIS_CLEAR_FILTERS"), function() Mine.clearFilters(panel) end)
  clearLink:SetPoint("RIGHT", panel, "TOPRIGHT", -C.PAD, -48)
  panel.clearFilters = clearLink

  -- Table
  panel.listCols = {
    UI.column("item", "SUBASTA_MIS_COL_ITEM", {flex = 2.6, valor = function(r) return r.nombre end,
      pintar = function(cell, r) cell.texto:SetText(UI.textoObjeto(r.nombre, r.calidad, r.icono)) end}),
    UI.column("count", "SUBASTA_RES_COL_CTD", {ancho = 52, justificado = "RIGHT",
      valor = function(r) return r.cantidad end}),
    UI.column("time", "SUBASTA_MIS_COL_TIME", {ancho = 76, justificado = "RIGHT",
      valor = function(r) return r.vendida and -1 or (r.tiempo or 999999) end,
      pintar = function(cell, r)
        if r.ida then
          cell.texto:SetText(L.t("TRADE_OWNED_" .. string.upper(r.ida)))
          colorTexto(cell.texto, "apagado")
        elseif r.vendida then
          cell.texto:SetText(L.t("SUBASTA_MIS_SOLD_BADGE"))
          colorTexto(cell.texto, "verde")
        else
          local txt, col = UI.tiempoTexto(r.tiempo)
          cell.texto:SetText(txt)
          colorTexto(cell.texto, col)
        end
      end}),
    UI.column("group", "TRADE_GROUP", {flex = 1.4, valor = function(r) return UI.hojaGrupo(r.ruta) end,
      pintar = function(cell, r) cell.texto:SetText(UI.grupoColoreado(r.ruta)) end}),
    UI.column("bid", "TRADE_BID", {ancho = 92, justificado = "RIGHT",
      valor = function(r) return r.conPuja and r.puja or nil end,
      pintar = function(cell, r) cell.texto:SetText(r.conPuja and UI.gold(r.puja) or "—") end}),
    UI.column("price", "TRADE_BUYOUT", {ancho = 104, justificado = "RIGHT",
      valor = function(r) return r.precioBruto end,
      pintar = function(cell, r) cell.texto:SetText(UI.gold(r.precioBruto)) end}),
  }
  local list = P.tabla(panel, {
    borde = true, menu = true, menuIzquierda = true, elegir = true, columnas = panel.listCols,
    alEntrar = UI.alEntrarObjeto, alSalir = UI.alSalirObjeto,
    totales = function(_, marks)
      local selected = next(marks)
      if selected then Orders.elegir(selected) end
      return nil
    end,
  })
  UI.envolverClicObjeto(list)
  list:SetPoint("TOPLEFT", panel, "TOPLEFT", C.PAD, -66)
  list:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -C.PAD, C.BOT + C.BTN_H + C.GAP + C.ROW_H + 6)
  panel.list = list

  -- Framed Totals Box
  local totalsBox = CreateFrame("Frame", nil, panel)
  totalsBox:SetHeight(C.ROW_H)
  totalsBox:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", C.PAD, C.BOT + C.BTN_H + C.GAP)
  totalsBox:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -C.PAD, C.BOT + C.BTN_H + C.GAP)
  Theme.panel(totalsBox, "secundario", {borde = true})
  local totals = UI.label(totalsBox, "tablaNegrita", 12, "CENTER")
  totals:SetPoint("LEFT", totalsBox, "LEFT", 8, 0)
  totals:SetPoint("RIGHT", totalsBox, "RIGHT", -8, 0)
  totals:SetWordWrap(false)
  colorTexto(totals, "texto")
  panel.totalsBox, panel.totals = totalsBox, totals

  -- Bottom Bar
  local action = P.boton(panel, L.t("TRADE_CANCEL"), function()
    if panel.actionQuote then Orders.confirmAction(panel.actionQuote) end
  end, {borde = true, ancho = 130, alto = C.BTN_H})
  action:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -C.PAD, C.BOT)
  action:SetScript("OnDoubleClick", function() end)
  panel.action = action

  local skip = P.boton(panel, L.t("TRADE_SKIP"), function() Orders.omitir() end, {borde = true, ancho = 96, alto = C.BTN_H})
  skip:SetPoint("RIGHT", action, "LEFT", -C.GAP, 0)
  panel.skip = skip

  local statusBox = CreateFrame("Frame", nil, panel)
  statusBox:SetHeight(C.BTN_H)
  statusBox:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", C.PAD, C.BOT)
  statusBox:SetPoint("RIGHT", skip, "LEFT", -C.GAP, 0)
  Theme.panel(statusBox, "hundido", {borde = true})
  local status = UI.label(statusBox, "texto", 12, "LEFT")
  status:SetPoint("LEFT", statusBox, "LEFT", 8, 0)
  status:SetPoint("RIGHT", statusBox, "RIGHT", -8, 0)
  status:SetWordWrap(false)
  colorTexto(status, "texto")
  panel.statusBox, panel.status = statusBox, status

  local prevSize = panel:GetScript("OnSizeChanged")
  panel:SetScript("OnSizeChanged", proteger(function(self, ...)
    if prevSize then prevSize(self, ...) end
    Mine.layout(self)
  end))
  Mine.layout(panel)
end

function Mine.idioma()
  if not mine then return end
  mine.reload:ponerTexto(L.t("TRADE_REFRESH"))
  mine.search.marcador:SetText(L.t("SUBASTA_MIS_FILTER_KEYWORD"))
  local function resizeCheck(cb, key)
    cb.texto:SetText(L.t(key))
    cb:SetSize(11 + 8 + math.ceil(Theme.anchoTexto(cb.texto)), 11)
  end
  resizeCheck(mine.hideBidsCheck, "TRADE_HIDE_BIDS")
  resizeCheck(mine.onlyBids, "TRADE_ONLY_BIDS")
  resizeCheck(mine.soldCheck, "TRADE_SOLD_ONLY")
  mine.clearFilters:ponerTexto(L.t("SUBASTA_MIS_CLEAR_FILTERS"))
  Mine.refreshGroupOptions(mine)
  UI.actualizarCabeceras(mine.list, mine.listCols)
  Mine.update()
end

---------------------------------------------------------------------------------------------------
-- Registration & Events
---------------------------------------------------------------------------------------------------

local READY = "AUCTION_HOUSE_THROTTLED_SYSTEM_READY"

local function updateOrders()
  Sell.update()
  if mine and mine:IsVisible() then UI.paintOrder(mine) end
end

local function updateReady()
  if sell and sell:IsVisible() then UI.paintReady(sell) end
  if mine and mine:IsVisible() then UI.paintReady(mine) end
end

local function leaveOrders()
  SNF.Eventos.dejar(READY, updateReady)
  UI.sinTooltip()
  Orders.parar()
end

Window.registrar("subasta", {
  crear = Sell.create,
  mostrar = function()
    SNF.Eventos.escuchar(READY, updateReady)
    Sell.show()
  end,
  ocultar = function()
    SNF.Eventos.dejar("BAG_UPDATE_DELAYED", Sell.refreshBags)
    if sell and sell.groupSearch then sell.groupSearch:ClearFocus() end
    leaveOrders()
  end,
  idioma = Sell.idioma,
})

Window.registrar("misSubastas", {
  crear = Mine.create,
  mostrar = function()
    SNF.Eventos.escuchar(READY, updateReady)
    Owned.olvidarIdas()
    Owned.pedir()
    Mine.refreshGroupOptions(mine)
    Mine.layout(mine)
    Mine.update()
  end,
  ocultar = function()
    if mine and mine.search then mine.search:ClearFocus() end
    leaveOrders()
  end,
  idioma = Mine.idioma,
})

SNF.Eventos.escuchar("SNF_COMMERCE_ORDERS", updateOrders)
SNF.Eventos.escuchar("SNF_COMERCIO_ESCANEO", updateOrders)
SNF.Eventos.escuchar("SNF_COMERCIO_BUSQUEDA", updateOrders)
SNF.Eventos.escuchar("PLAYER_REGEN_ENABLED", updateOrders)
SNF.Eventos.escuchar("PLAYER_REGEN_DISABLED", function()
  if sell and sell.groupSearch then sell.groupSearch:ClearFocus() end
  if mine and mine.search then mine.search:ClearFocus() end
  updateOrders()
end)
SNF.Eventos.escuchar("SNF_COMERCIO_MIS", function()
  Mine.update()
  Sell.update()
end)
