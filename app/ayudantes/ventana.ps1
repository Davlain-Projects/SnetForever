# Ventana de configuracion de motores y ajustes de SnetForever (WinForms, tema Forge Dark & Copper).
# Se carga con dot-sourcing desde bandeja.ps1 en el mismo hilo STA de WinForms (0 ms al abrir, sin otro proceso).
# Este archivo es solo ASCII de 7 bits: todos los textos ES/EN llegan en UTF-8 por JSON desde Node (mensaje "ui").

$script:cerrandoApp = $false
$script:actualizandoUi = $false
$script:uiInicializada = $false
$script:camposSucios = $false
$script:valoresServidor = @{}
$script:ultimoUi = $null
$script:ventana = $null
$script:ui = @{}
$script:agyModeloIds = @('')
$script:t3SubIds = @('')
$script:t3ModeloEntries = @(@{ id = ''; proveedor = ''; modelo = '' })
$script:t3SuscripcionesDatos = @()
$script:t3CatalogoDatos = @()

$script:CODIGOS_IDIOMA = @('auto', 'es', 'en')
$script:CODIGOS_MOTOR = @('auto', 'agy', 't3', 'claude', 'codex')
$script:MOTORES_UI = @('agy', 't3', 'claude', 'codex')

function HexColor([string]$hex) {
  return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

$script:PALETA = @{
  bg = HexColor '#18181B'
  header = HexColor '#1F1F24'
  card = HexColor '#222227'
  border = HexColor '#33333A'
  accent = HexColor '#C87D4B'
  accentHover = HexColor '#D99B52'
  input = HexColor '#141417'
  text = HexColor '#F4F4F6'
  muted = HexColor '#A1A1AA'
  btn = HexColor '#2C2C33'
  btnHover = HexColor '#3A3A44'
  pillOk = HexColor '#2E7D32'
  pillWarn = HexColor '#B45309'
  pillIdle = HexColor '#52525B'
  bannerOkBg = HexColor '#1E3A24'
  bannerOkFg = HexColor '#DCFCE7'
  bannerWarnBg = HexColor '#3D280C'
  bannerWarnFg = HexColor '#FEF3C7'
  bannerErrBg = HexColor '#3F161A'
  bannerErrFg = HexColor '#FEE2E2'
  bannerInfoBg = HexColor '#26262E'
  bannerInfoFg = HexColor '#F4F4F6'
}

$script:FUENTES = @{
  titulo = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
  subtitulo = New-Object System.Drawing.Font('Segoe UI', 10.5, [System.Drawing.FontStyle]::Bold)
  normal = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Regular)
  negrita = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
  pequena = New-Object System.Drawing.Font('Segoe UI', 8.25, [System.Drawing.FontStyle]::Regular)
  pill = New-Object System.Drawing.Font('Segoe UI', 8.25, [System.Drawing.FontStyle]::Bold)
}

function EnviarUi([hashtable]$payload) {
  $payload['t'] = 'ui'
  Enviar $payload
}

function ColorEstadoPill([string]$estado) {
  switch ($estado) {
    'ok' { return $script:PALETA.pillOk }
    'sin_sesion' { return $script:PALETA.pillWarn }
    'sin_vincular' { return $script:PALETA.pillWarn }
    'servidor_cerrado' { return $script:PALETA.pillWarn }
    'pago_por_uso' { return $script:PALETA.pillWarn }
    'limite' { return $script:PALETA.pillWarn }
    default { return $script:PALETA.pillIdle }
  }
}

function NuevoLabel([string]$texto, $fuente, $color, [int]$x, [int]$y, [int]$w = 0, [int]$h = 0) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $texto
  $l.Font = $fuente
  $l.ForeColor = $color
  $l.BackColor = [System.Drawing.Color]::Transparent
  $l.Location = New-Object System.Drawing.Point($x, $y)
  if ($w -gt 0 -and $h -gt 0) {
    $l.AutoSize = $false
    $l.Size = New-Object System.Drawing.Size($w, $h)
  } else {
    $l.AutoSize = $true
  }
  return $l
}

function NuevoPill([string]$texto, $bg, [int]$x, [int]$y) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $texto
  $l.Font = $script:FUENTES.pill
  $l.ForeColor = $script:PALETA.text
  $l.BackColor = $bg
  $l.AutoSize = $true
  $l.Padding = New-Object System.Windows.Forms.Padding(8, 3, 8, 3)
  $l.Location = New-Object System.Drawing.Point($x, $y)
  return $l
}

function NuevoTextBox([int]$x, [int]$y, [int]$w) {
  $tb = New-Object System.Windows.Forms.TextBox
  $tb.Font = $script:FUENTES.normal
  $tb.BackColor = $script:PALETA.input
  $tb.ForeColor = $script:PALETA.text
  $tb.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $tb.Location = New-Object System.Drawing.Point($x, $y)
  $tb.Size = New-Object System.Drawing.Size($w, 24)
  $tb.Add_TextChanged({
    if (-not $script:actualizandoUi) { $script:camposSucios = $true }
  })
  return $tb
}

function NuevoComboEditable([int]$x, [int]$y, [int]$w) {
  $cb = New-Object System.Windows.Forms.ComboBox
  $cb.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDown
  $cb.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $cb.BackColor = $script:PALETA.input
  $cb.ForeColor = $script:PALETA.text
  $cb.Font = $script:FUENTES.normal
  $cb.Location = New-Object System.Drawing.Point($x, $y)
  $cb.Size = New-Object System.Drawing.Size($w, 24)
  $cb.Add_TextChanged({
    if (-not $script:actualizandoUi) { $script:camposSucios = $true }
  })
  $cb.Add_SelectedIndexChanged({
    if (-not $script:actualizandoUi) { $script:camposSucios = $true }
  })
  return $cb
}

function NuevoBoton([string]$texto, [bool]$primario, [int]$x, [int]$y, [int]$w, [int]$h = 30) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $texto
  $b.Font = if ($primario) { $script:FUENTES.negrita } else { $script:FUENTES.normal }
  $b.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $b.BackColor = if ($primario) { $script:PALETA.accent } else { $script:PALETA.btn }
  $b.ForeColor = if ($primario) { HexColor '#141417' } else { $script:PALETA.text }
  $b.FlatAppearance.BorderSize = 1
  $b.FlatAppearance.BorderColor = if ($primario) { $script:PALETA.accentHover } else { $script:PALETA.border }
  $b.FlatAppearance.MouseOverBackColor = if ($primario) { $script:PALETA.accentHover } else { $script:PALETA.btnHover }
  $b.Cursor = [System.Windows.Forms.Cursors]::Hand
  $b.Location = New-Object System.Drawing.Point($x, $y)
  $b.Size = New-Object System.Drawing.Size($w, $h)
  return $b
}

function NuevaTarjeta([int]$h) {
  $p = New-Object System.Windows.Forms.Panel
  $p.BackColor = $script:PALETA.card
  $p.Size = New-Object System.Drawing.Size(640, $h)
  $p.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, 12)
  $p.Tag = $script:PALETA.border
  $p.Add_Paint({
    param($sender, $e)
    $colorBorde = if ($sender.Tag -is [System.Drawing.Color]) { $sender.Tag } else { $script:PALETA.border }
    $pen = New-Object System.Drawing.Pen($colorBorde, 1)
    try {
      $e.Graphics.DrawRectangle($pen, 0, 0, $sender.Width - 1, $sender.Height - 1)
    } finally {
      $pen.Dispose()
    }
  })
  return $p
}

function CargarIconoVentana {
  try {
    $ruta = Join-Path $PSScriptRoot '..\recursos\snetforever.ico'
    if (Test-Path -LiteralPath $ruta) { return New-Object System.Drawing.Icon($ruta) }
  } catch { }
  if ($iconos -and $iconos.ok) { return $iconos.ok }
  return [System.Drawing.SystemIcons]::Application
}

function ActualizarTextBoxSeguro([string]$clave, $tb, [string]$valor, [bool]$forzar) {
  $anterior = if ($script:valoresServidor.ContainsKey($clave)) { [string]$script:valoresServidor[$clave] } else { $null }
  $cambioServidor = ($anterior -ne $valor)
  $script:valoresServidor[$clave] = $valor
  if ($forzar -or -not $script:uiInicializada -or ($cambioServidor -and -not $tb.Focused)) {
    if ($tb.Text -ne $valor) { $tb.Text = $valor }
  }
}

function ResolverValorAgyModelo {
  $cb = $script:ui.cmbAgyModelo
  if ($null -eq $cb) { return '' }
  $idx = $cb.SelectedIndex
  if ($idx -ge 0 -and $idx -lt $script:agyModeloIds.Count -and $cb.Text -eq [string]$cb.Items[$idx]) {
    return [string]$script:agyModeloIds[$idx]
  }
  $txt = $cb.Text.Trim()
  if ($txt -eq '') { return '' }
  for ($i = 0; $i -lt $cb.Items.Count -and $i -lt $script:agyModeloIds.Count; $i++) {
    if ([string]$cb.Items[$i] -eq $txt) { return [string]$script:agyModeloIds[$i] }
  }
  return $txt
}

function ResolverValorT3Proveedor {
  $cb = $script:ui.cmbT3Proveedor
  if ($null -eq $cb) { return '' }
  $idx = $cb.SelectedIndex
  if ($idx -ge 0 -and $idx -lt $script:t3SubIds.Count -and $cb.Text -eq [string]$cb.Items[$idx]) {
    return [string]$script:t3SubIds[$idx]
  }
  $txt = $cb.Text.Trim()
  if ($txt -eq '') { return '' }
  for ($i = 0; $i -lt $cb.Items.Count -and $i -lt $script:t3SubIds.Count; $i++) {
    if ([string]$cb.Items[$i] -eq $txt) { return [string]$script:t3SubIds[$i] }
  }
  return $txt
}

function ResolverValorT3Modelo {
  $provElegido = ResolverValorT3Proveedor
  $cb = $script:ui.cmbT3Modelo
  if ($null -eq $cb) { return @{ proveedor = $provElegido; modelo = '' } }
  $idx = $cb.SelectedIndex
  if ($idx -ge 0 -and $idx -lt $script:t3ModeloEntries.Count -and $cb.Text -eq [string]$cb.Items[$idx]) {
    $entry = $script:t3ModeloEntries[$idx]
    $mVal = [string]$entry.modelo
    if ($mVal -eq '') { return @{ proveedor = $provElegido; modelo = '' } }
    $pVal = if ([string]$entry.proveedor -ne '') { [string]$entry.proveedor } else { $provElegido }
    return @{ proveedor = $pVal; modelo = $mVal }
  }
  $txt = $cb.Text.Trim()
  if ($txt -eq '') { return @{ proveedor = $provElegido; modelo = '' } }
  for ($i = 0; $i -lt $cb.Items.Count -and $i -lt $script:t3ModeloEntries.Count; $i++) {
    if ([string]$cb.Items[$i] -eq $txt) {
      $entry = $script:t3ModeloEntries[$i]
      $mVal = [string]$entry.modelo
      if ($mVal -eq '') { return @{ proveedor = $provElegido; modelo = '' } }
      $pVal = if ([string]$entry.proveedor -ne '') { [string]$entry.proveedor } else { $provElegido }
      return @{ proveedor = $pVal; modelo = $mVal }
    }
  }
  if ($txt.Contains('/')) {
    $pos = $txt.IndexOf('/')
    $pTxt = $txt.Substring(0, $pos).Trim()
    $mTxt = $txt.Substring($pos + 1).Trim()
    if ($pTxt -ne '' -and $mTxt -ne '') { return @{ proveedor = $pTxt; modelo = $mTxt } }
  }
  return @{ proveedor = $provElegido; modelo = $txt }
}

function PoblarComboAgyModelos($catalogo, $tx, [string]$valorDeseado) {
  $cb = $script:ui.cmbAgyModelo
  if ($null -eq $cb) { return }
  $etqAuto = TextoSeguro $tx 'modeloAgyAuto' 'Automatico (modelo por defecto de AGY)'
  $items = New-Object System.Collections.ArrayList
  $ids = New-Object System.Collections.ArrayList
  [void]$items.Add($etqAuto)
  [void]$ids.Add('')
  $vistos = @{}
  foreach ($m in @($catalogo)) {
    if ($null -eq $m) { continue }
    $id = if ($m -is [string]) { $m.Trim() } else { [string]$m.id }
    if ([string]::IsNullOrWhiteSpace($id) -or $vistos.ContainsKey($id)) { continue }
    $vistos[$id] = $true
    $nom = if ($m -is [string]) { $id } elseif ($m.nombre) { [string]$m.nombre } else { $id }
    [void]$items.Add($nom)
    [void]$ids.Add($id)
  }
  $cb.Items.Clear()
  foreach ($it in $items) { [void]$cb.Items.Add([string]$it) }
  $script:agyModeloIds = @($ids)
  $deseado = if ($null -ne $valorDeseado) { $valorDeseado.Trim() } else { '' }
  if ($deseado -eq '') {
    $cb.SelectedIndex = 0
    return
  }
  $idx = -1
  for ($i = 1; $i -lt $script:agyModeloIds.Count; $i++) {
    if ([string]$script:agyModeloIds[$i] -eq $deseado) { $idx = $i; break }
  }
  if ($idx -ge 0) {
    $cb.SelectedIndex = $idx
  } else {
    $cb.SelectedIndex = -1
    $cb.Text = $deseado
  }
}

function PoblarComboT3Suscripciones($suscripciones, $tx, [string]$provDeseado) {
  $cb = $script:ui.cmbT3Proveedor
  if ($null -eq $cb) { return }
  $etqAuto = TextoSeguro $tx 't3SuscripcionAuto' 'Automatica (por defecto de T3 Code)'
  $tplUno = TextoSeguro $tx 't3ModeloUno' '1 modelo'
  $tplVarios = TextoSeguro $tx 't3ModelosVarios' '%n modelos'
  $items = New-Object System.Collections.ArrayList
  $ids = New-Object System.Collections.ArrayList
  [void]$items.Add($etqAuto)
  [void]$ids.Add('')
  $vistos = @{}
  foreach ($s in @($suscripciones)) {
    if ($null -eq $s) { continue }
    $sId = [string]$s.id
    if ([string]::IsNullOrWhiteSpace($sId) -or $vistos.ContainsKey($sId)) { continue }
    $vistos[$sId] = $true
    $sNom = if ($s.nombre) { [string]$s.nombre } else { $sId }
    $cnt = if ($null -ne $s.modelos) { @($s.modelos).Count } else { 0 }
    if ($cnt -gt 0) {
      $suf = if ($cnt -eq 1) { $tplUno } else { $tplVarios.Replace('%n', [string]$cnt) }
      $etq = "$sNom ($suf)"
    } else {
      $etq = $sNom
    }
    [void]$items.Add($etq)
    [void]$ids.Add($sId)
  }
  $cb.Items.Clear()
  foreach ($it in $items) { [void]$cb.Items.Add([string]$it) }
  $script:t3SubIds = @($ids)
  $deseado = if ($null -ne $provDeseado) { $provDeseado.Trim() } else { '' }
  if ($deseado -eq '') {
    $cb.SelectedIndex = 0
    return
  }
  $idx = -1
  for ($i = 1; $i -lt $script:t3SubIds.Count; $i++) {
    if ([string]$script:t3SubIds[$i] -eq $deseado) { $idx = $i; break }
  }
  if ($idx -ge 0) {
    $cb.SelectedIndex = $idx
  } else {
    $cb.SelectedIndex = -1
    $cb.Text = $deseado
  }
}

function PoblarComboT3Modelos([string]$provId, $tx, [string]$modeloDeseado) {
  $cb = $script:ui.cmbT3Modelo
  if ($null -eq $cb) { return }
  $prov = if ($null -ne $provId) { $provId.Trim() } else { '' }
  $items = New-Object System.Collections.ArrayList
  $entries = New-Object System.Collections.ArrayList
  if ($prov -ne '') {
    $etqDef = TextoSeguro $tx 't3ModeloPorDefectoSuscripcion' 'Por defecto de la suscripcion'
    [void]$items.Add($etqDef)
    [void]$entries.Add(@{ id = ''; proveedor = $prov; modelo = '' })
    foreach ($s in @($script:t3SuscripcionesDatos)) {
      if ($null -eq $s -or [string]$s.id -ne $prov) { continue }
      foreach ($m in @($s.modelos)) {
        if ($null -eq $m) { continue }
        $mId = [string]$m.id
        if ([string]::IsNullOrWhiteSpace($mId)) { continue }
        $mNom = if ($m.nombre) { [string]$m.nombre } else { $mId }
        [void]$items.Add($mNom)
        [void]$entries.Add(@{ id = $mId; proveedor = $prov; modelo = $mId })
      }
      break
    }
  } else {
    $etqAuto = TextoSeguro $tx 't3ModeloAuto' 'Automatico'
    [void]$items.Add($etqAuto)
    [void]$entries.Add(@{ id = ''; proveedor = ''; modelo = '' })
    if ($script:t3CatalogoDatos.Count -gt 0) {
      foreach ($m in @($script:t3CatalogoDatos)) {
        if ($null -eq $m) { continue }
        $mId = [string]$m.id
        $mMod = if ($m.modelo) { [string]$m.modelo } else { $mId }
        $mProv = if ($m.proveedor) { [string]$m.proveedor } else { '' }
        if ([string]::IsNullOrWhiteSpace($mMod)) { continue }
        $mNom = if ($m.nombre) { [string]$m.nombre } else { $mId }
        [void]$items.Add($mNom)
        [void]$entries.Add(@{ id = $mId; proveedor = $mProv; modelo = $mMod })
      }
    } else {
      $sep = [char]0x00B7
      foreach ($s in @($script:t3SuscripcionesDatos)) {
        if ($null -eq $s) { continue }
        $sId = [string]$s.id
        $sNom = if ($s.nombre) { [string]$s.nombre } else { $sId }
        foreach ($m in @($s.modelos)) {
          if ($null -eq $m) { continue }
          $mId = [string]$m.id
          if ([string]::IsNullOrWhiteSpace($mId)) { continue }
          $mNom = if ($m.nombre) { [string]$m.nombre } else { $mId }
          [void]$items.Add("$sNom $sep $mNom")
          [void]$entries.Add(@{ id = "$sId/$mId"; proveedor = $sId; modelo = $mId })
        }
      }
    }
  }
  $cb.Items.Clear()
  foreach ($it in $items) { [void]$cb.Items.Add([string]$it) }
  $script:t3ModeloEntries = @($entries)
  $deseado = if ($null -ne $modeloDeseado) { $modeloDeseado.Trim() } else { '' }
  if ($deseado -eq '') {
    $cb.SelectedIndex = 0
    return
  }
  $idx = -1
  for ($i = 1; $i -lt $script:t3ModeloEntries.Count; $i++) {
    $e = $script:t3ModeloEntries[$i]
    if ([string]$e.modelo -eq $deseado -or [string]$e.id -eq $deseado) {
      if ($prov -eq '' -or [string]$e.proveedor -eq $prov) { $idx = $i; break }
    }
  }
  if ($idx -ge 0) {
    $cb.SelectedIndex = $idx
  } else {
    $cb.SelectedIndex = -1
    $cb.Text = $deseado
  }
}

function RecogerConfigMotores {
  $t3Sel = ResolverValorT3Modelo
  return @{
    agy = @{
      ruta = $script:ui.txtAgyRuta.Text.Trim()
      modelo = ResolverValorAgyModelo
    }
    t3 = @{
      ruta = $script:ui.txtT3Ruta.Text.Trim()
      baseDir = $script:ui.txtT3BaseDir.Text.Trim()
      proyecto = $script:ui.txtT3Proyecto.Text.Trim()
      proveedor = [string]$t3Sel.proveedor
      modelo = [string]$t3Sel.modelo
    }
    claude = @{
      ruta = $script:ui.txtClaudeRuta.Text.Trim()
    }
    codex = @{
      ruta = $script:ui.txtCodexRuta.Text.Trim()
    }
  }
}

function ReorganizarVentana {
  if ($null -eq $script:ventana -or $null -eq $script:ui.scroll) { return }
  $ancho = [Math]::Max(580, $script:ui.scroll.ClientSize.Width - 32)
  $y = 14
  foreach ($ctrl in $script:ui.bloques) {
    if (-not $ctrl.Visible) { continue }
    $ctrl.Location = New-Object System.Drawing.Point(16, $y)
    $ctrl.Width = $ancho
    $y += $ctrl.Height + 12
  }
  $script:ui.espaciador.Location = New-Object System.Drawing.Point(16, $y)
  # Ajustar anchos internos que dependen del ancho de la tarjeta
  $anchoInput = [Math]::Max(200, $ancho - 32)
  $anchoMitad = [Math]::Max(140, [int](($ancho - 48) / 2))
  $xMitad = 16 + $anchoMitad + 16

  $script:ui.pnlBanner.Width = $ancho - 32
  $script:ui.lblBanner.Width = $ancho - 52

  # Active engine row layout
  $wCombo = [Math]::Min(240, [Math]::Max(180, [int]($anchoInput * 0.36)))
  $wBtnAct = [Math]::Max(140, [int](($anchoInput - $wCombo - 20) / 2))
  $script:ui.cmbMotor.Location = New-Object System.Drawing.Point(16, 40)
  $script:ui.cmbMotor.Width = $wCombo
  $script:ui.btnComprobar.Location = New-Object System.Drawing.Point((16 + $wCombo + 10), 38)
  $script:ui.btnComprobar.Width = $wBtnAct
  $xProbar = 16 + $wCombo + 10 + $wBtnAct + 10
  $script:ui.btnProbar.Location = New-Object System.Drawing.Point($xProbar, 38)
  $script:ui.btnProbar.Width = [Math]::Max($wBtnAct, ($ancho - 16) - $xProbar)

  # Footer checkboxes side by side without overlap
  $script:ui.chkAutoAct.Location = New-Object System.Drawing.Point([Math]::Max(230, $script:ui.chkInicio.Right + 28), 42)

  # Footer quick action buttons laid out evenly across card width
  $gap = 8
  $btnAncho = [Math]::Max(110, [int](($anchoInput - (3 * $gap)) / 4))
  $script:ui.btnDatos.Location = New-Object System.Drawing.Point(16, 78)
  $script:ui.btnDatos.Width = $btnAncho
  $script:ui.btnGuias.Location = New-Object System.Drawing.Point((16 + $btnAncho + $gap), 78)
  $script:ui.btnGuias.Width = $btnAncho
  $script:ui.btnRegistro.Location = New-Object System.Drawing.Point((16 + 2 * ($btnAncho + $gap)), 78)
  $script:ui.btnRegistro.Width = $btnAncho
  $xUlt = 16 + 3 * ($btnAncho + $gap)
  $script:ui.btnActualizar.Location = New-Object System.Drawing.Point($xUlt, 78)
  $script:ui.btnActualizar.Width = [Math]::Max($btnAncho, ($ancho - 16) - $xUlt)

  $script:ui.txtAgyRuta.Width = $anchoInput
  $script:ui.cmbAgyModelo.Width = $anchoInput
  $script:ui.lblAgyHint.Width = $anchoInput

  $script:ui.txtT3Ruta.Width = $anchoInput
  $script:ui.txtT3BaseDir.Width = $anchoMitad
  $script:ui.lblT3Proyecto.Location = New-Object System.Drawing.Point($xMitad, 118)
  $script:ui.txtT3Proyecto.Location = New-Object System.Drawing.Point($xMitad, 138)
  $script:ui.txtT3Proyecto.Width = $anchoMitad
  $script:ui.cmbT3Proveedor.Width = $anchoMitad
  $script:ui.lblT3Modelo.Location = New-Object System.Drawing.Point($xMitad, 170)
  $script:ui.cmbT3Modelo.Location = New-Object System.Drawing.Point($xMitad, 190)
  $script:ui.cmbT3Modelo.Width = $anchoMitad
  $script:ui.lblT3Hint.Width = $anchoInput

  $script:ui.txtClaudeRuta.Width = $anchoInput
  $script:ui.lblClaudeHint.Width = $anchoInput

  $script:ui.txtCodexRuta.Width = $anchoInput
  $script:ui.lblCodexHint.Width = $anchoInput

  # Header derecho (selector idioma)
  $wHdr = $script:ui.header.ClientSize.Width
  $script:ui.cmbIdioma.Location = New-Object System.Drawing.Point([Math]::Max(360, $wHdr - 156), 19)
  $script:ui.lblIdioma.Location = New-Object System.Drawing.Point([Math]::Max(280, $script:ui.cmbIdioma.Left - $script:ui.lblIdioma.Width - 8), 23)
  $script:ui.lineaCobre.Width = $wHdr
}

function Inicializar-VentanaConfig {
  if ($null -ne $script:ventana) { return $script:ventana }

  $f = New-Object System.Windows.Forms.Form
  $f.Text = 'SnetForever'
  $f.Size = New-Object System.Drawing.Size(700, 680)
  $f.MinimumSize = New-Object System.Drawing.Size(640, 560)
  $f.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
  $f.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::Dpi
  $f.BackColor = $script:PALETA.bg
  $f.ForeColor = $script:PALETA.text
  $f.Font = $script:FUENTES.normal
  $f.Icon = CargarIconoVentana
  $f.KeyPreview = $true

  $f.Add_KeyDown({
    param($sender, $e)
    if ($e.KeyCode -eq [System.Windows.Forms.Keys]::Escape) {
      $sender.Hide()
      $e.Handled = $true
    }
  })

  $f.Add_FormClosing({
    param($sender, $e)
    if (-not $script:cerrandoApp -and $e.CloseReason -eq [System.Windows.Forms.CloseReason]::UserClosing) {
      $e.Cancel = $true
      $sender.Hide()
    }
  })

  # ---------- 1. Header bar ----------
  $header = New-Object System.Windows.Forms.Panel
  $header.Dock = [System.Windows.Forms.DockStyle]::Top
  $header.Height = 64
  $header.BackColor = $script:PALETA.header

  $lblTitulo = NuevoLabel 'SnetForever' $script:FUENTES.titulo $script:PALETA.text 16 14
  $lblVersion = NuevoLabel '' $script:FUENTES.negrita $script:PALETA.accentHover 154 20
  $lblJuegoPill = NuevoPill 'Game' $script:PALETA.pillIdle 220 18

  $lblIdioma = NuevoLabel 'Idioma:' $script:FUENTES.normal $script:PALETA.muted 440 23
  $cmbIdioma = New-Object System.Windows.Forms.ComboBox
  $cmbIdioma.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDownList
  $cmbIdioma.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $cmbIdioma.BackColor = $script:PALETA.input
  $cmbIdioma.ForeColor = $script:PALETA.text
  $cmbIdioma.Font = $script:FUENTES.normal
  $cmbIdioma.Size = New-Object System.Drawing.Size(140, 24)
  $cmbIdioma.Location = New-Object System.Drawing.Point(520, 19)
  [void]$cmbIdioma.Items.AddRange(@('Auto', 'Espanol', 'English'))
  $cmbIdioma.SelectedIndex = 0
  $cmbIdioma.Add_SelectedIndexChanged({
    if ($script:actualizandoUi) { return }
    $idx = $script:ui.cmbIdioma.SelectedIndex
    if ($idx -ge 0 -and $idx -lt $script:CODIGOS_IDIOMA.Count) {
      EnviarUi @{ accion = 'cambiar_idioma'; valor = $script:CODIGOS_IDIOMA[$idx] }
    }
  })

  $lineaCobre = New-Object System.Windows.Forms.Panel
  $lineaCobre.BackColor = $script:PALETA.accent
  $lineaCobre.Location = New-Object System.Drawing.Point(0, 62)
  $lineaCobre.Size = New-Object System.Drawing.Size(700, 2)

  $header.Controls.AddRange(@($lblTitulo, $lblVersion, $lblJuegoPill, $lblIdioma, $cmbIdioma, $lineaCobre))

  # ---------- Scroll container ----------
  $scroll = New-Object System.Windows.Forms.Panel
  $scroll.Dock = [System.Windows.Forms.DockStyle]::Fill
  $scroll.AutoScroll = $true
  $scroll.BackColor = $script:PALETA.bg

  # ---------- 2. Active Engine Bar ----------
  $cardActivo = NuevaTarjeta 112
  $lblMotorActivo = NuevoLabel 'Motor activo' $script:FUENTES.subtitulo $script:PALETA.text 16 12
  $cmbMotor = New-Object System.Windows.Forms.ComboBox
  $cmbMotor.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDownList
  $cmbMotor.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $cmbMotor.BackColor = $script:PALETA.input
  $cmbMotor.ForeColor = $script:PALETA.text
  $cmbMotor.Font = $script:FUENTES.normal
  $cmbMotor.Location = New-Object System.Drawing.Point(16, 40)
  $cmbMotor.Size = New-Object System.Drawing.Size(220, 26)
  [void]$cmbMotor.Items.AddRange(@('Auto', 'AGY (Antigravity)', 'T3 Code', 'Claude Code', 'ChatGPT (Codex)'))
  $cmbMotor.SelectedIndex = 0
  $cmbMotor.Add_SelectedIndexChanged({
    if ($script:actualizandoUi) { return }
    $idx = $script:ui.cmbMotor.SelectedIndex
    if ($idx -ge 0 -and $idx -lt $script:CODIGOS_MOTOR.Count) {
      EnviarUi @{ accion = 'elegir_motor'; valor = $script:CODIGOS_MOTOR[$idx] }
    }
  })

  $btnComprobar = NuevoBoton 'Comprobar motores' $false 248 38 170 30
  $btnComprobar.Add_Click({ EnviarUi @{ accion = 'comprobar' } })

  $btnProbar = NuevoBoton 'Probar respuesta IA' $true 430 38 175 30
  $btnProbar.Add_Click({ EnviarUi @{ accion = 'probar_ia_ventana' } })

  $pnlBanner = New-Object System.Windows.Forms.Panel
  $pnlBanner.Location = New-Object System.Drawing.Point(16, 78)
  $pnlBanner.Size = New-Object System.Drawing.Size(608, 46)
  $pnlBanner.BackColor = $script:PALETA.bannerInfoBg
  $pnlBanner.Visible = $false
  $lblBanner = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.bannerInfoFg 10 6 588 34
  $pnlBanner.Controls.Add($lblBanner)

  $cardActivo.Controls.AddRange(@($lblMotorActivo, $cmbMotor, $btnComprobar, $btnProbar, $pnlBanner))

  # ---------- 3A. AGY Card ----------
  $cardAgy = NuevaTarjeta 186
  $lblAgyTitulo = NuevoLabel 'AGY (Antigravity)' $script:FUENTES.subtitulo $script:PALETA.text 16 12
  $pillAgy = NuevoPill 'idle' $script:PALETA.pillIdle 210 11
  $lblAgyVer = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 360 15
  $lblAgyHint = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 16 40 608 24
  $lblAgyRuta = NuevoLabel 'Ruta ejecutable (opcional)' $script:FUENTES.pequena $script:PALETA.muted 16 68
  $txtAgyRuta = NuevoTextBox 16 86 608
  $lblAgyModelo = NuevoLabel 'Modelo por defecto (opcional)' $script:FUENTES.pequena $script:PALETA.muted 16 118
  $cmbAgyModelo = NuevoComboEditable 16 136 608
  $cardAgy.Controls.AddRange(@($lblAgyTitulo, $pillAgy, $lblAgyVer, $lblAgyHint, $lblAgyRuta, $txtAgyRuta, $lblAgyModelo, $cmbAgyModelo))

  # ---------- 3B. T3 Code Card ----------
  $cardT3 = NuevaTarjeta 266
  $lblT3Titulo = NuevoLabel 'T3 Code' $script:FUENTES.subtitulo $script:PALETA.text 16 12
  $pillT3 = NuevoPill 'idle' $script:PALETA.pillIdle 210 11
  $lblT3Ver = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 360 15
  $lblT3Hint = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 16 40 608 24
  $lblT3Ruta = NuevoLabel 'Ruta ejecutable (opcional)' $script:FUENTES.pequena $script:PALETA.muted 16 68
  $txtT3Ruta = NuevoTextBox 16 86 608
  $lblT3BaseDir = NuevoLabel 'Carpeta base (~/.t3)' $script:FUENTES.pequena $script:PALETA.muted 16 118
  $txtT3BaseDir = NuevoTextBox 16 138 296
  $lblT3Proyecto = NuevoLabel 'Proyecto (carpeta)' $script:FUENTES.pequena $script:PALETA.muted 328 118
  $txtT3Proyecto = NuevoTextBox 328 138 296
  $lblT3Proveedor = NuevoLabel 'Suscripcion habilitada' $script:FUENTES.pequena $script:PALETA.muted 16 170
  $cmbT3Proveedor = NuevoComboEditable 16 190 296
  $lblT3Modelo = NuevoLabel 'Modelo disponible' $script:FUENTES.pequena $script:PALETA.muted 328 170
  $cmbT3Modelo = NuevoComboEditable 328 190 296
  $cmbT3Proveedor.Add_SelectedIndexChanged({
    if ($script:actualizandoUi) { return }
    $script:camposSucios = $true
    $provId = ResolverValorT3Proveedor
    $txActual = if ($null -ne $script:ultimoUi) { $script:ultimoUi.textos } else { $null }
    $prev = $script:actualizandoUi
    $script:actualizandoUi = $true
    try {
      PoblarComboT3Modelos $provId $txActual ''
    } finally {
      $script:actualizandoUi = $prev
    }
  })
  $btnVincularT3 = NuevoBoton 'Vincular T3 Code' $true 16 224 190 30
  $btnVincularT3.Add_Click({
    $script:camposSucios = $false
    $t3Sel = ResolverValorT3Modelo
    EnviarUi @{
      accion = 'vincular_t3'
      ruta = $script:ui.txtT3Ruta.Text.Trim()
      baseDir = $script:ui.txtT3BaseDir.Text.Trim()
      proyecto = $script:ui.txtT3Proyecto.Text.Trim()
      proveedor = [string]$t3Sel.proveedor
      modelo = [string]$t3Sel.modelo
    }
  })
  $cardT3.Controls.AddRange(@(
    $lblT3Titulo, $pillT3, $lblT3Ver, $lblT3Hint,
    $lblT3Ruta, $txtT3Ruta,
    $lblT3BaseDir, $txtT3BaseDir, $lblT3Proyecto, $txtT3Proyecto,
    $lblT3Proveedor, $cmbT3Proveedor, $lblT3Modelo, $cmbT3Modelo,
    $btnVincularT3
  ))

  # ---------- 3C. Claude Code Card ----------
  $cardClaude = NuevaTarjeta 128
  $lblClaudeTitulo = NuevoLabel 'Claude Code' $script:FUENTES.subtitulo $script:PALETA.text 16 12
  $pillClaude = NuevoPill 'idle' $script:PALETA.pillIdle 210 11
  $lblClaudeVer = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 360 15
  $lblClaudeHint = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 16 40 608 24
  $lblClaudeRuta = NuevoLabel 'Ruta ejecutable (opcional)' $script:FUENTES.pequena $script:PALETA.muted 16 68
  $txtClaudeRuta = NuevoTextBox 16 86 608
  $cardClaude.Controls.AddRange(@($lblClaudeTitulo, $pillClaude, $lblClaudeVer, $lblClaudeHint, $lblClaudeRuta, $txtClaudeRuta))

  # ---------- 3D. Codex Card ----------
  $cardCodex = NuevaTarjeta 128
  $lblCodexTitulo = NuevoLabel 'ChatGPT (Codex)' $script:FUENTES.subtitulo $script:PALETA.text 16 12
  $pillCodex = NuevoPill 'idle' $script:PALETA.pillIdle 210 11
  $lblCodexVer = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 360 15
  $lblCodexHint = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 16 40 608 24
  $lblCodexRuta = NuevoLabel 'Ruta ejecutable (opcional)' $script:FUENTES.pequena $script:PALETA.muted 16 68
  $txtCodexRuta = NuevoTextBox 16 86 608
  $cardCodex.Controls.AddRange(@($lblCodexTitulo, $pillCodex, $lblCodexVer, $lblCodexHint, $lblCodexRuta, $txtCodexRuta))

  # ---------- Save Settings Row ----------
  $pnlGuardar = New-Object System.Windows.Forms.Panel
  $pnlGuardar.BackColor = $script:PALETA.bg
  $pnlGuardar.Size = New-Object System.Drawing.Size(640, 38)
  $btnGuardar = NuevoBoton 'Guardar ajustes' $true 0 2 180 32
  $btnGuardar.Add_Click({
    $script:camposSucios = $false
    $cfg = RecogerConfigMotores
    $cfg['accion'] = 'guardar_config_motores'
    EnviarUi $cfg
  })
  $lblGuardarHint = NuevoLabel '' $script:FUENTES.pequena $script:PALETA.muted 194 10
  $pnlGuardar.Controls.AddRange(@($btnGuardar, $lblGuardarHint))

  # ---------- 4. General & Quick Actions Footer ----------
  $cardGeneral = NuevaTarjeta 124
  $lblGeneral = NuevoLabel 'General' $script:FUENTES.subtitulo $script:PALETA.text 16 12

  $chkInicio = New-Object System.Windows.Forms.CheckBox
  $chkInicio.Text = 'Arrancar con Windows'
  $chkInicio.Font = $script:FUENTES.normal
  $chkInicio.ForeColor = $script:PALETA.text
  $chkInicio.BackColor = [System.Drawing.Color]::Transparent
  $chkInicio.AutoSize = $true
  $chkInicio.Location = New-Object System.Drawing.Point(16, 42)
  $chkInicio.Add_CheckedChanged({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_inicio'; valor = [bool]$script:ui.chkInicio.Checked }
  })

  $chkAutoAct = New-Object System.Windows.Forms.CheckBox
  $chkAutoAct.Text = 'Actualizaciones automaticas'
  $chkAutoAct.Font = $script:FUENTES.normal
  $chkAutoAct.ForeColor = $script:PALETA.text
  $chkAutoAct.BackColor = [System.Drawing.Color]::Transparent
  $chkAutoAct.AutoSize = $true
  $chkAutoAct.Checked = $true
  $chkAutoAct.Location = New-Object System.Drawing.Point(250, 42)
  $chkAutoAct.Add_CheckedChanged({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_auto_actualizar'; valor = [bool]$script:ui.chkAutoAct.Checked }
  })

  $btnDatos = NuevoBoton 'Carpeta de datos' $false 16 78 138 30
  $btnDatos.Add_Click({ EnviarUi @{ accion = 'abrir_datos' } })
  $btnGuias = NuevoBoton 'Carpeta de guias' $false 164 78 138 30
  $btnGuias.Add_Click({ EnviarUi @{ accion = 'abrir_guias' } })
  $btnRegistro = NuevoBoton 'Ver registro' $false 312 78 120 30
  $btnRegistro.Add_Click({ EnviarUi @{ accion = 'abrir_registro' } })
  $btnActualizar = NuevoBoton 'Buscar actualizaciones' $false 442 78 182 30
  $btnActualizar.Add_Click({ EnviarUi @{ accion = 'buscar_actualizaciones' } })

  $cardGeneral.Controls.AddRange(@($lblGeneral, $chkInicio, $chkAutoAct, $btnDatos, $btnGuias, $btnRegistro, $btnActualizar))

  $espaciador = New-Object System.Windows.Forms.Panel
  $espaciador.Size = New-Object System.Drawing.Size(10, 12)
  $espaciador.BackColor = $script:PALETA.bg

  $bloques = @($cardActivo, $cardAgy, $cardT3, $cardClaude, $cardCodex, $pnlGuardar, $cardGeneral)
  foreach ($b in $bloques) { [void]$scroll.Controls.Add($b) }
  [void]$scroll.Controls.Add($espaciador)

  # Dock order: Fill first, Top second in Controls.Add (or Add Fill then Add Top)
  $f.Controls.Add($scroll)
  $f.Controls.Add($header)

  $tooltip = New-Object System.Windows.Forms.ToolTip
  $tooltip.AutoPopDelay = 7000
  $tooltip.InitialDelay = 400
  $tooltip.ReshowDelay = 200

  $script:ui = @{
    tooltip = $tooltip
    header = $header; scroll = $scroll; lineaCobre = $lineaCobre; bloques = $bloques; espaciador = $espaciador
    lblTitulo = $lblTitulo; lblVersion = $lblVersion; lblJuegoPill = $lblJuegoPill
    lblIdioma = $lblIdioma; cmbIdioma = $cmbIdioma
    cardActivo = $cardActivo; lblMotorActivo = $lblMotorActivo; cmbMotor = $cmbMotor
    btnComprobar = $btnComprobar; btnProbar = $btnProbar; pnlBanner = $pnlBanner; lblBanner = $lblBanner
    cardAgy = $cardAgy; lblAgyTitulo = $lblAgyTitulo; pillAgy = $pillAgy; lblAgyVer = $lblAgyVer
    lblAgyHint = $lblAgyHint; lblAgyRuta = $lblAgyRuta; txtAgyRuta = $txtAgyRuta
    lblAgyModelo = $lblAgyModelo; cmbAgyModelo = $cmbAgyModelo
    cardT3 = $cardT3; lblT3Titulo = $lblT3Titulo; pillT3 = $pillT3; lblT3Ver = $lblT3Ver
    lblT3Hint = $lblT3Hint; lblT3Ruta = $lblT3Ruta; txtT3Ruta = $txtT3Ruta
    lblT3BaseDir = $lblT3BaseDir; txtT3BaseDir = $txtT3BaseDir; lblT3Proyecto = $lblT3Proyecto; txtT3Proyecto = $txtT3Proyecto
    lblT3Proveedor = $lblT3Proveedor; cmbT3Proveedor = $cmbT3Proveedor; lblT3Modelo = $lblT3Modelo; cmbT3Modelo = $cmbT3Modelo
    btnVincularT3 = $btnVincularT3
    cardClaude = $cardClaude; lblClaudeTitulo = $lblClaudeTitulo; pillClaude = $pillClaude; lblClaudeVer = $lblClaudeVer
    lblClaudeHint = $lblClaudeHint; lblClaudeRuta = $lblClaudeRuta; txtClaudeRuta = $txtClaudeRuta
    cardCodex = $cardCodex; lblCodexTitulo = $lblCodexTitulo; pillCodex = $pillCodex; lblCodexVer = $lblCodexVer
    lblCodexHint = $lblCodexHint; lblCodexRuta = $lblCodexRuta; txtCodexRuta = $txtCodexRuta
    btnGuardar = $btnGuardar; lblGuardarHint = $lblGuardarHint
    cardGeneral = $cardGeneral; lblGeneral = $lblGeneral; chkInicio = $chkInicio; chkAutoAct = $chkAutoAct
    btnDatos = $btnDatos; btnGuias = $btnGuias; btnRegistro = $btnRegistro; btnActualizar = $btnActualizar
    tarjetas = @{ agy = $cardAgy; t3 = $cardT3; claude = $cardClaude; codex = $cardCodex }
    pills = @{ agy = $pillAgy; t3 = $pillT3; claude = $pillClaude; codex = $pillCodex }
    versiones = @{ agy = $lblAgyVer; t3 = $lblT3Ver; claude = $lblClaudeVer; codex = $lblCodexVer }
    hints = @{ agy = $lblAgyHint; t3 = $lblT3Hint; claude = $lblClaudeHint; codex = $lblCodexHint }
    titulosCard = @{ agy = $lblAgyTitulo; t3 = $lblT3Titulo; claude = $lblClaudeTitulo; codex = $lblCodexTitulo }
  }

  $script:ventana = $f
  $f.Add_Resize({ ReorganizarVentana })
  $scroll.Add_Resize({ ReorganizarVentana })
  ReorganizarVentana
  if ($null -ne $script:ultimoUi) { Aplicar-EstadoVentana $script:ultimoUi }
  return $f
}

function Mostrar-VentanaConfig {
  $v = Inicializar-VentanaConfig
  if (-not $v.Visible) { $v.Show() }
  $v.WindowState = [System.Windows.Forms.FormWindowState]::Normal
  $v.Activate()
  $v.BringToFront()
}

function TextoSeguro($obj, [string]$prop, [string]$defecto) {
  if ($null -ne $obj -and $null -ne $obj.$prop -and [string]$obj.$prop -ne '') { return [string]$obj.$prop }
  return $defecto
}

function Aplicar-EstadoVentana($datos) {
  if ($null -eq $datos) { return }
  $script:ultimoUi = $datos
  $v = Inicializar-VentanaConfig
  $script:actualizandoUi = $true
  try {
    $tx = $datos.textos
    $forzar = ($datos.forzarCampos -eq $true)
    if ($forzar) { $script:camposSucios = $false }

    # Header
    $tituloVentana = TextoSeguro $tx 'ventanaTitulo' 'SnetForever'
    $v.Text = $tituloVentana
    $script:ui.lblTitulo.Text = TextoSeguro $tx 'titulo' 'SnetForever'
    $ver = if ($datos.version) { "v$($datos.version)" } else { '' }
    $script:ui.lblVersion.Text = $ver
    $script:ui.lblVersion.Location = New-Object System.Drawing.Point(($script:ui.lblTitulo.Right + 8), 20)

    if ($null -ne $datos.juego) {
      $script:ui.lblJuegoPill.Text = TextoSeguro $datos.juego 'texto' ''
      $estJuego = [string]$datos.juego.estado
      $script:ui.lblJuegoPill.BackColor = if ($estJuego -eq 'ok') { $script:PALETA.pillOk } elseif ($estJuego -eq 'aviso') { $script:PALETA.pillWarn } else { $script:PALETA.pillIdle }
      $script:ui.lblJuegoPill.Visible = ($script:ui.lblJuegoPill.Text -ne '')
      $script:ui.lblJuegoPill.Location = New-Object System.Drawing.Point(($script:ui.lblVersion.Right + 10), 18)
    }

    $script:ui.lblIdioma.Text = TextoSeguro $tx 'idioma' 'Idioma:'
    $opcIdioma = @(
      (TextoSeguro $tx 'idiomaAuto' 'Auto'),
      (TextoSeguro $tx 'idiomaEs' 'Espanol'),
      (TextoSeguro $tx 'idiomaEn' 'English')
    )
    $script:ui.cmbIdioma.Items.Clear()
    [void]$script:ui.cmbIdioma.Items.AddRange($opcIdioma)
    $idxIdioma = [Array]::IndexOf($script:CODIGOS_IDIOMA, [string]$datos.idioma)
    if ($idxIdioma -lt 0) { $idxIdioma = 0 }
    $script:ui.cmbIdioma.SelectedIndex = $idxIdioma

    # Active engine bar
    $script:ui.lblMotorActivo.Text = TextoSeguro $tx 'motorActivo' 'Motor activo'
    $opcMotor = @(
      (TextoSeguro $tx 'motorAuto' 'Auto'),
      (TextoSeguro $tx 'motorAgy' 'AGY (Antigravity)'),
      (TextoSeguro $tx 'motorT3' 'T3 Code'),
      (TextoSeguro $tx 'motorClaude' 'Claude Code'),
      (TextoSeguro $tx 'motorCodex' 'ChatGPT (Codex)')
    )
    $script:ui.cmbMotor.Items.Clear()
    [void]$script:ui.cmbMotor.Items.AddRange($opcMotor)
    $idxMotor = [Array]::IndexOf($script:CODIGOS_MOTOR, [string]$datos.motorElegido)
    if ($idxMotor -lt 0) { $idxMotor = 0 }
    $script:ui.cmbMotor.SelectedIndex = $idxMotor

    $comprobando = ($datos.comprobando -eq $true)
    $probando = ($datos.probando -eq $true)
    $vinculandoT3 = ($datos.vinculandoT3 -eq $true)
    $script:ui.btnComprobar.Text = if ($comprobando) { TextoSeguro $tx 'comprobandoBtn' 'Comprobando...' } else { TextoSeguro $tx 'comprobarBtn' 'Comprobar motores' }
    $script:ui.btnComprobar.Enabled = (-not $comprobando)
    $script:ui.btnProbar.Text = if ($probando) { TextoSeguro $tx 'probandoBtn' 'Probando...' } else { TextoSeguro $tx 'probarBtn' 'Probar respuesta IA' }
    $script:ui.btnProbar.Enabled = (-not $probando)

    # Banner
    if ($null -ne $datos.banner -and [string]$datos.banner.texto -ne '') {
      $script:ui.lblBanner.Text = [string]$datos.banner.texto
      switch ([string]$datos.banner.tipo) {
        'ok' { $script:ui.pnlBanner.BackColor = $script:PALETA.bannerOkBg; $script:ui.lblBanner.ForeColor = $script:PALETA.bannerOkFg }
        'aviso' { $script:ui.pnlBanner.BackColor = $script:PALETA.bannerWarnBg; $script:ui.lblBanner.ForeColor = $script:PALETA.bannerWarnFg }
        'error' { $script:ui.pnlBanner.BackColor = $script:PALETA.bannerErrBg; $script:ui.lblBanner.ForeColor = $script:PALETA.bannerErrFg }
        default { $script:ui.pnlBanner.BackColor = $script:PALETA.bannerInfoBg; $script:ui.lblBanner.ForeColor = $script:PALETA.bannerInfoFg }
      }
      $script:ui.pnlBanner.Visible = $true
      $script:ui.cardActivo.Height = 136
    } else {
      $script:ui.lblBanner.Text = ''
      $script:ui.pnlBanner.Visible = $false
      $script:ui.cardActivo.Height = 82
    }

    # Engine card labels
    $script:ui.lblAgyTitulo.Text = TextoSeguro $tx 'motorAgy' 'AGY (Antigravity)'
    $script:ui.lblT3Titulo.Text = TextoSeguro $tx 'motorT3' 'T3 Code'
    $script:ui.lblClaudeTitulo.Text = TextoSeguro $tx 'motorClaude' 'Claude Code'
    $script:ui.lblCodexTitulo.Text = TextoSeguro $tx 'motorCodex' 'ChatGPT (Codex)'

    $lblRutaTexto = TextoSeguro $tx 'campoRuta' 'Ruta ejecutable (opcional)'
    $script:ui.lblAgyRuta.Text = $lblRutaTexto
    $script:ui.lblT3Ruta.Text = $lblRutaTexto
    $script:ui.lblClaudeRuta.Text = $lblRutaTexto
    $script:ui.lblCodexRuta.Text = $lblRutaTexto
    $script:ui.lblAgyModelo.Text = TextoSeguro $tx 'campoModeloAgy' 'Modelo por defecto (opcional)'
    $script:ui.lblT3BaseDir.Text = TextoSeguro $tx 'campoBaseDirT3' 'Carpeta base (~/.t3)'
    $script:ui.lblT3Proyecto.Text = TextoSeguro $tx 'campoProyectoT3' 'Proyecto (SnetForever)'
    $script:ui.lblT3Proveedor.Text = TextoSeguro $tx 'campoProveedorT3' 'Suscripcion habilitada'
    $script:ui.lblT3Modelo.Text = TextoSeguro $tx 'campoModeloT3' 'Modelo disponible'
    $script:ui.btnVincularT3.Text = if ($vinculandoT3) { TextoSeguro $tx 'vinculandoT3Btn' 'Vinculando...' } else { TextoSeguro $tx 'vincularT3Btn' 'Vincular T3 Code' }
    $script:ui.btnVincularT3.Enabled = (-not $vinculandoT3)

    # Engine states & values
    $activo = [string]$datos.motorActivo
    $estadosTx = if ($null -ne $tx -and $null -ne $tx.estados) { $tx.estados } else { $null }
    foreach ($k in $script:MOTORES_UI) {
      $info = if ($null -ne $datos.motores) { $datos.motores.$k } else { $null }
      $est = if ($null -ne $info -and $info.estado) { [string]$info.estado } else { 'desconocido' }
      $etiquetaEst = TextoSeguro $estadosTx $est $est
      $pill = $script:ui.pills[$k]
      $pill.Text = $etiquetaEst
      $pill.BackColor = ColorEstadoPill $est
      $pill.Location = New-Object System.Drawing.Point(($script:ui.titulosCard[$k].Right + 12), 11)

      $verLbl = $script:ui.versiones[$k]
      $verLbl.Text = if ($null -ne $info -and $info.version) { "v$($info.version)" } else { '' }
      $verLbl.Location = New-Object System.Drawing.Point(($pill.Right + 10), 15)

      $hint = if ($null -ne $info -and $info.motivo) { [string]$info.motivo } else { '' }
      $script:ui.hints[$k].Text = $hint

      $card = $script:ui.tarjetas[$k]
      $bordeNuevo = if ($activo -eq $k) { $script:PALETA.accent } else { $script:PALETA.border }
      if ($card.Tag -ne $bordeNuevo) {
        $card.Tag = $bordeNuevo
        $card.Invalidate()
      }
    }

    if ($null -ne $datos.motores) {
      if ($null -ne $datos.motores.agy) {
        ActualizarTextBoxSeguro 'agy.ruta' $script:ui.txtAgyRuta ([string]$datos.motores.agy.ruta) $forzar
        $srvAgyMod = [string]$datos.motores.agy.modelo
        $antAgyMod = if ($script:valoresServidor.ContainsKey('agy.modelo')) { [string]$script:valoresServidor['agy.modelo'] } else { $null }
        $cambioAgyMod = ($antAgyMod -ne $srvAgyMod)
        $script:valoresServidor['agy.modelo'] = $srvAgyMod
        $deseadoAgyMod = if ($forzar -or -not $script:uiInicializada -or ($cambioAgyMod -and -not $script:ui.cmbAgyModelo.Focused)) { $srvAgyMod } else { ResolverValorAgyModelo }
        $catAgy = if ($null -ne $datos.motores.agy.catalogoModelos) { @($datos.motores.agy.catalogoModelos) } elseif ($null -ne $datos.motores.agy.modelos) { @($datos.motores.agy.modelos) } else { @() }
        PoblarComboAgyModelos $catAgy $tx $deseadoAgyMod
      }
      if ($null -ne $datos.motores.t3) {
        ActualizarTextBoxSeguro 't3.ruta' $script:ui.txtT3Ruta ([string]$datos.motores.t3.ruta) $forzar
        ActualizarTextBoxSeguro 't3.baseDir' $script:ui.txtT3BaseDir ([string]$datos.motores.t3.baseDir) $forzar
        ActualizarTextBoxSeguro 't3.proyecto' $script:ui.txtT3Proyecto ([string]$datos.motores.t3.proyecto) $forzar

        $script:t3SuscripcionesDatos = if ($null -ne $datos.motores.t3.suscripciones) { @($datos.motores.t3.suscripciones) } else { @() }
        $script:t3CatalogoDatos = if ($null -ne $datos.motores.t3.catalogoModelos) { @($datos.motores.t3.catalogoModelos) } else { @() }

        $srvT3Prov = [string]$datos.motores.t3.proveedor
        $antT3Prov = if ($script:valoresServidor.ContainsKey('t3.proveedor')) { [string]$script:valoresServidor['t3.proveedor'] } else { $null }
        $cambioT3Prov = ($antT3Prov -ne $srvT3Prov)
        $script:valoresServidor['t3.proveedor'] = $srvT3Prov
        $deseadoT3Prov = if ($forzar -or -not $script:uiInicializada -or ($cambioT3Prov -and -not $script:ui.cmbT3Proveedor.Focused)) { $srvT3Prov } else { ResolverValorT3Proveedor }

        $srvT3Mod = [string]$datos.motores.t3.modelo
        $antT3Mod = if ($script:valoresServidor.ContainsKey('t3.modelo')) { [string]$script:valoresServidor['t3.modelo'] } else { $null }
        $cambioT3Mod = ($antT3Mod -ne $srvT3Mod)
        $script:valoresServidor['t3.modelo'] = $srvT3Mod
        $actualT3Sel = ResolverValorT3Modelo
        $deseadoT3Mod = if ($forzar -or -not $script:uiInicializada -or ($cambioT3Mod -and -not $script:ui.cmbT3Modelo.Focused)) { $srvT3Mod } else { [string]$actualT3Sel.modelo }

        PoblarComboT3Suscripciones $script:t3SuscripcionesDatos $tx $deseadoT3Prov
        PoblarComboT3Modelos $deseadoT3Prov $tx $deseadoT3Mod
      }
      if ($null -ne $datos.motores.claude) {
        ActualizarTextBoxSeguro 'claude.ruta' $script:ui.txtClaudeRuta ([string]$datos.motores.claude.ruta) $forzar
      }
      if ($null -ne $datos.motores.codex) {
        ActualizarTextBoxSeguro 'codex.ruta' $script:ui.txtCodexRuta ([string]$datos.motores.codex.ruta) $forzar
      }
    }

    # Save & General footer
    $script:ui.btnGuardar.Text = TextoSeguro $tx 'guardarBtn' 'Guardar ajustes'
    $script:ui.lblGuardarHint.Text = TextoSeguro $tx 'guardarHint' ''
    $script:ui.lblGeneral.Text = TextoSeguro $tx 'generalTitulo' 'General'
    $script:ui.chkInicio.Text = TextoSeguro $tx 'inicioWindows' 'Arrancar con Windows'
    $script:ui.chkAutoAct.Text = TextoSeguro $tx 'autoActualizar' 'Actualizaciones automaticas'
    $script:ui.chkInicio.Checked = ($datos.inicio -eq $true)
    $script:ui.chkAutoAct.Checked = ($datos.autoActualizar -ne $false)

    $script:ui.btnDatos.Text = TextoSeguro $tx 'abrirDatos' 'Carpeta de datos'
    $script:ui.btnGuias.Text = TextoSeguro $tx 'abrirGuias' 'Carpeta de guias'
    $script:ui.btnRegistro.Text = TextoSeguro $tx 'abrirRegistro' 'Ver registro'
    $script:ui.btnActualizar.Text = TextoSeguro $tx 'buscarActualizaciones' 'Buscar actualizaciones'

    $tips = if ($null -ne $tx -and $null -ne $tx.tooltips) { $tx.tooltips } else { $null }
    if ($null -ne $tips -and $null -ne $script:ui.tooltip) {
      $script:ui.tooltip.SetToolTip($script:ui.cmbIdioma, (TextoSeguro $tips 'idioma' ''))
      $script:ui.tooltip.SetToolTip($script:ui.cmbMotor, (TextoSeguro $tips 'motor' ''))
      $script:ui.tooltip.SetToolTip($script:ui.btnComprobar, (TextoSeguro $tips 'comprobar' ''))
      $script:ui.tooltip.SetToolTip($script:ui.btnProbar, (TextoSeguro $tips 'probar' ''))
      $script:ui.tooltip.SetToolTip($script:ui.btnVincularT3, (TextoSeguro $tips 'vincularT3' ''))
      $script:ui.tooltip.SetToolTip($script:ui.btnGuardar, (TextoSeguro $tips 'guardar' ''))
    }

    $script:uiInicializada = $true
    ReorganizarVentana
  } finally {
    $script:actualizandoUi = $false
  }
}

function Aplicar-AccionPruebaVentana($m) {
  $null = Inicializar-VentanaConfig
  switch ([string]$m.accion) {
    'seleccionar_agy_modelo' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbAgyModelo.Items.Count) {
        $script:ui.cmbAgyModelo.SelectedIndex = $i
      }
    }
    'seleccionar_t3_sub' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbT3Proveedor.Items.Count) {
        $script:ui.cmbT3Proveedor.SelectedIndex = $i
      }
    }
    'seleccionar_t3_modelo' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbT3Modelo.Items.Count) {
        $script:ui.cmbT3Modelo.SelectedIndex = $i
      }
    }
  }
}

function Resumen-VentanaPrueba {
  $v = Inicializar-VentanaConfig
  $t3Sel = ResolverValorT3Modelo
  return @{
    t = 'ventana_lista'
    titulo = [string]$v.Text
    idioma = [string]$script:ui.cmbIdioma.SelectedItem
    motor = [string]$script:ui.cmbMotor.SelectedItem
    comprobar = [string]$script:ui.btnComprobar.Text
    probar = [string]$script:ui.btnProbar.Text
    guardar = [string]$script:ui.btnGuardar.Text
    vincularT3 = [string]$script:ui.btnVincularT3.Text
    banner = [string]$script:ui.lblBanner.Text
    inicio = [bool]$script:ui.chkInicio.Checked
    autoActualizar = [bool]$script:ui.chkAutoAct.Checked
    estados = @{
      agy = [string]$script:ui.pillAgy.Text
      t3 = [string]$script:ui.pillT3.Text
      claude = [string]$script:ui.pillClaude.Text
      codex = [string]$script:ui.pillCodex.Text
    }
    hints = @{
      agy = [string]$script:ui.lblAgyHint.Text
      t3 = [string]$script:ui.lblT3Hint.Text
    }
    colores = @{
      agy = [System.Drawing.ColorTranslator]::ToHtml($script:ui.pillAgy.BackColor)
      t3 = [System.Drawing.ColorTranslator]::ToHtml($script:ui.pillT3.BackColor)
      claude = [System.Drawing.ColorTranslator]::ToHtml($script:ui.pillClaude.BackColor)
      codex = [System.Drawing.ColorTranslator]::ToHtml($script:ui.pillCodex.BackColor)
    }
    campos = @{
      agyRuta = [string]$script:ui.txtAgyRuta.Text
      agyModelo = [string](ResolverValorAgyModelo)
      t3BaseDir = [string]$script:ui.txtT3BaseDir.Text
      t3Proyecto = [string]$script:ui.txtT3Proyecto.Text
    }
    combos = @{
      agyModeloTexto = [string]$script:ui.cmbAgyModelo.Text
      agyModelos = @($script:ui.cmbAgyModelo.Items | ForEach-Object { [string]$_ })
      t3Proveedor = [string]$t3Sel.proveedor
      t3ProveedorTexto = [string]$script:ui.cmbT3Proveedor.Text
      t3Suscripciones = @($script:ui.cmbT3Proveedor.Items | ForEach-Object { [string]$_ })
      t3Modelo = [string]$t3Sel.modelo
      t3ModeloTexto = [string]$script:ui.cmbT3Modelo.Text
      t3Modelos = @($script:ui.cmbT3Modelo.Items | ForEach-Object { [string]$_ })
    }
    configRecogida = RecogerConfigMotores
  }
}

function Cerrar-VentanaConfig {
  $script:cerrandoApp = $true
  if ($null -ne $script:ventana) {
    try {
      $script:ventana.Close()
      $script:ventana.Dispose()
    } catch { }
    $script:ventana = $null
  }
}
