# Ventana de configuracion de motores y ajustes de SnetForever (WPF nativo, tema Forge Dark & Copper).
# Se carga con dot-sourcing desde bandeja.ps1 en el mismo hilo STA (0 ms al abrir, sin otro proceso).
# Este archivo es solo ASCII de 7 bits: todos los textos ES/EN llegan en UTF-8 por JSON desde Node (mensaje "ui").

Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName WindowsFormsIntegration

$script:cerrandoApp = $false
$script:actualizandoUi = $false
$script:uiInicializada = $false
$script:camposSucios = $false
$script:valoresServidor = @{}
$script:ultimoUi = $null
$script:ventana = $null
$script:ui = @{}
$script:motorElegidoCodigo = 'auto'
$script:agyModeloIds = @('')
$script:claudeModeloIds = @('')
$script:codexModeloIds = @('')
$script:t3SubIds = @('')
$script:t3ModeloEntries = @(@{ id = ''; proveedor = ''; modelo = '' })
$script:t3SuscripcionesDatos = @()
$script:t3CatalogoDatos = @()

$script:CODIGOS_IDIOMA = @('auto', 'es', 'en')
$script:CODIGOS_MOTOR = @('auto', 'agy', 't3', 'claude', 'codex')
$script:MOTORES_UI = @('agy', 't3', 'claude', 'codex')

function Brocha([string]$hex) {
  $color = [System.Windows.Media.ColorConverter]::ConvertFromString($hex)
  $b = New-Object System.Windows.Media.SolidColorBrush($color)
  $b.Freeze()
  return $b
}

function ColorHexDeBrocha($brocha) {
  if ($brocha -is [System.Windows.Media.SolidColorBrush]) {
    $c = $brocha.Color
    return ('#{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B)
  }
  return ''
}

$script:BRUSH = @{
  bg = Brocha '#09090C'
  surface = Brocha '#16161B'
  surfaceRaised = Brocha '#1F1F26'
  surfaceHover = Brocha '#24242C'
  border = Brocha '#2F2F38'
  borderStrong = Brocha '#43434E'
  borderControl = Brocha '#6A6A78'
  text = Brocha '#FAFAFA'
  muted = Brocha '#A8A8B3'
  accent = Brocha '#E6AC72'
  accentStrong = Brocha '#C97A40'
  accentSoft = Brocha '#2A1E17'
  pillOkBg = Brocha '#1A2E1D'
  pillOkFg = Brocha '#7FB77E'
  pillOkBorder = Brocha '#2D5233'
  pillWarnBg = Brocha '#332614'
  pillWarnFg = Brocha '#D6A76A'
  pillWarnBorder = Brocha '#5C4322'
  pillIdleBg = Brocha '#1F1F26'
  pillIdleFg = Brocha '#A8A8B3'
  pillIdleBorder = Brocha '#43434E'
  bannerErrBg = Brocha '#35191D'
  bannerErrFg = Brocha '#F29999'
  bannerErrBorder = Brocha '#6B2D35'
  bannerInfoBg = Brocha '#1F1F26'
  bannerInfoFg = Brocha '#FAFAFA'
  bannerInfoBorder = Brocha '#43434E'
}

function EnviarUi([hashtable]$payload) {
  $payload['t'] = 'ui'
  Enviar $payload
}

function EstiloEstadoPill([string]$estado) {
  switch ($estado) {
    'ok' { return @{ bg = $script:BRUSH.pillOkBg; fg = $script:BRUSH.pillOkFg; border = $script:BRUSH.pillOkBorder } }
    'sin_sesion' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    'sin_vincular' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    'servidor_cerrado' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    'pago_por_uso' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    'limite' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    'aviso' { return @{ bg = $script:BRUSH.pillWarnBg; fg = $script:BRUSH.pillWarnFg; border = $script:BRUSH.pillWarnBorder } }
    default { return @{ bg = $script:BRUSH.pillIdleBg; fg = $script:BRUSH.pillIdleFg; border = $script:BRUSH.pillIdleBorder } }
  }
}

function AplicarEstiloPill($borderCtrl, $textCtrl, [string]$estado) {
  $st = EstiloEstadoPill $estado
  $borderCtrl.Background = $st.bg
  $borderCtrl.BorderBrush = $st.border
  $textCtrl.Foreground = $st.fg
}

function TextoSeguro($obj, [string]$prop, [string]$defecto) {
  if ($null -ne $obj -and $null -ne $obj.$prop -and [string]$obj.$prop -ne '') { return [string]$obj.$prop }
  return $defecto
}

function CargarIconoWpf {
  try {
    $ruta = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\recursos\snetforever.ico'))
    if (Test-Path -LiteralPath $ruta) {
      $uri = New-Object System.Uri($ruta, [System.UriKind]::Absolute)
      return [System.Windows.Media.Imaging.BitmapFrame]::Create($uri)
    }
  } catch { }
  return $null
}

function ActualizarTextBoxSeguro([string]$clave, $tb, [string]$valor, [bool]$forzar) {
  $anterior = if ($script:valoresServidor.ContainsKey($clave)) { [string]$script:valoresServidor[$clave] } else { $null }
  $cambioServidor = ($anterior -ne $valor)
  $script:valoresServidor[$clave] = $valor
  if ($forzar -or -not $script:uiInicializada -or ($cambioServidor -and -not $tb.IsKeyboardFocusWithin)) {
    if ($tb.Text -ne $valor) { $tb.Text = $valor }
  }
}

function ResolverValorComboSimple($cb, [string[]]$ids) {
  if ($null -eq $cb) { return '' }
  $idx = $cb.SelectedIndex
  if ($idx -ge 0 -and $idx -lt $ids.Count -and $cb.Text -eq [string]$cb.Items[$idx]) {
    return [string]$ids[$idx]
  }
  $txt = if ($null -ne $cb.Text) { $cb.Text.Trim() } else { '' }
  if ($txt -eq '') { return '' }
  for ($i = 0; $i -lt $cb.Items.Count -and $i -lt $ids.Count; $i++) {
    if ([string]$cb.Items[$i] -eq $txt) { return [string]$ids[$i] }
  }
  return $txt
}

function PoblarComboSimple($cb, $catalogo, [string]$etqAuto, [string]$valorDeseado) {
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
  $arrIds = [string[]]@($ids)
  $deseado = if ($null -ne $valorDeseado) { $valorDeseado.Trim() } else { '' }
  if ($deseado -eq '') {
    $cb.SelectedIndex = 0
    $cb.Text = [string]$cb.Items[0]
    return ,$arrIds
  }
  $idx = -1
  for ($i = 1; $i -lt $arrIds.Count; $i++) {
    if ([string]$arrIds[$i] -eq $deseado) { $idx = $i; break }
  }
  if ($idx -ge 0) {
    $cb.SelectedIndex = $idx
    $cb.Text = [string]$cb.Items[$idx]
  } else {
    $cb.SelectedIndex = -1
    $cb.Text = $deseado
  }
  return ,$arrIds
}

function ResolverValorAgyModelo {
  return ResolverValorComboSimple $script:ui.cmbAgyModelo $script:agyModeloIds
}

function ResolverValorClaudeModelo {
  return ResolverValorComboSimple $script:ui.cmbClaudeModelo $script:claudeModeloIds
}

function ResolverValorCodexModelo {
  return ResolverValorComboSimple $script:ui.cmbCodexModelo $script:codexModeloIds
}

function ResolverValorT3Proveedor {
  return ResolverValorComboSimple $script:ui.cmbT3Proveedor $script:t3SubIds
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
  $txt = if ($null -ne $cb.Text) { $cb.Text.Trim() } else { '' }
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
  $script:t3SubIds = [string[]]@($ids)
  $deseado = if ($null -ne $provDeseado) { $provDeseado.Trim() } else { '' }
  if ($deseado -eq '') {
    $cb.SelectedIndex = 0
    $cb.Text = [string]$cb.Items[0]
    return
  }
  $idx = -1
  for ($i = 1; $i -lt $script:t3SubIds.Count; $i++) {
    if ([string]$script:t3SubIds[$i] -eq $deseado) { $idx = $i; break }
  }
  if ($idx -ge 0) {
    $cb.SelectedIndex = $idx
    $cb.Text = [string]$cb.Items[$idx]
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
    $cb.Text = [string]$cb.Items[0]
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
    $cb.Text = [string]$cb.Items[$idx]
  } else {
    $cb.SelectedIndex = -1
    $cb.Text = $deseado
  }
}

function ActualizarSegmentosMotor([string]$codigo) {
  $val = if ($script:CODIGOS_MOTOR -contains $codigo) { $codigo } else { 'auto' }
  $script:motorElegidoCodigo = $val
  foreach ($k in $script:CODIGOS_MOTOR) {
    $btn = $script:ui.segMotores[$k]
    if ($null -eq $btn) { continue }
    $btn.Tag = if ($k -eq $val) { 'active' } else { $k }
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
      modelo = ResolverValorClaudeModelo
    }
    codex = @{
      ruta = $script:ui.txtCodexRuta.Text.Trim()
      modelo = ResolverValorCodexModelo
    }
  }
}

$script:XAML_VENTANA = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="SnetForever"
        Width="1080" Height="720"
        MinWidth="960" MinHeight="650"
        WindowStartupLocation="CenterScreen"
        Background="#09090C"
        Foreground="#FAFAFA"
        FontFamily="Segoe UI"
        FontSize="12.5"
        SnapsToDevicePixels="True"
        UseLayoutRounding="True"
        TextOptions.TextFormattingMode="Display">
  <Window.Resources>
    <Style x:Key="DarkToolTipStyle" TargetType="ToolTip">
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="BorderBrush" Value="#43434E"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="10,6"/>
      <Setter Property="FontSize" Value="12"/>
    </Style>
    <Style TargetType="ToolTip" BasedOn="{StaticResource DarkToolTipStyle}"/>

    <Style x:Key="FieldLabel" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="FontSize" Value="11.5"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Margin" Value="0,0,0,5"/>
      <Setter Property="TextTrimming" Value="CharacterEllipsis"/>
    </Style>

    <Style x:Key="CardTitle" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="FontSize" Value="14.5"/>
      <Setter Property="FontWeight" Value="Bold"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
    </Style>

    <Style x:Key="CardVersion" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="FontSize" Value="11.5"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
      <Setter Property="Margin" Value="8,1,0,0"/>
    </Style>

    <Style x:Key="CardSubtitle" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="TextTrimming" Value="CharacterEllipsis"/>
      <Setter Property="Margin" Value="0,5,0,10"/>
    </Style>

    <Style x:Key="EngineCard" TargetType="Border">
      <Setter Property="Background" Value="#16161B"/>
      <Setter Property="BorderBrush" Value="#2F2F38"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="CornerRadius" Value="14"/>
      <Setter Property="Padding" Value="18,14"/>
    </Style>

    <Style x:Key="StatusPillBorder" TargetType="Border">
      <Setter Property="CornerRadius" Value="10"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="9,2"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="BorderBrush" Value="#43434E"/>
    </Style>

    <Style x:Key="StatusPillText" TargetType="TextBlock">
      <Setter Property="FontSize" Value="11"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
    </Style>

    <Style x:Key="ActiveBadgeBorder" TargetType="Border">
      <Setter Property="CornerRadius" Value="10"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="8,2"/>
      <Setter Property="Margin" Value="8,0,0,0"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
      <Setter Property="Background" Value="#2A1E17"/>
      <Setter Property="BorderBrush" Value="#E6AC72"/>
      <Setter Property="Visibility" Value="Collapsed"/>
    </Style>

    <Style x:Key="ActiveBadgeText" TargetType="TextBlock">
      <Setter Property="FontSize" Value="11"/>
      <Setter Property="FontWeight" Value="Bold"/>
      <Setter Property="Foreground" Value="#E6AC72"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
    </Style>

    <Style x:Key="DarkTextBox" TargetType="TextBox">
      <Setter Property="Height" Value="32"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="CaretBrush" Value="#E6AC72"/>
      <Setter Property="SelectionBrush" Value="#C97A40"/>
      <Setter Property="BorderBrush" Value="#6A6A78"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="10,0"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="TextBox">
            <Border x:Name="Bd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="9"
                    SnapsToDevicePixels="True">
              <ScrollViewer x:Name="PART_ContentHost"
                            Focusable="False"
                            HorizontalScrollBarVisibility="Hidden"
                            VerticalScrollBarVisibility="Hidden"
                            Margin="0"
                            VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="BorderBrush" Value="#E6AC72"/>
              </Trigger>
              <Trigger Property="IsKeyboardFocused" Value="True">
                <Setter TargetName="Bd" Property="BorderBrush" Value="#E6AC72"/>
                <Setter TargetName="Bd" Property="Background" Value="#24242C"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="Bd" Property="Opacity" Value="0.5"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="DarkComboBoxItem" TargetType="ComboBoxItem">
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="Padding" Value="9,6"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ComboBoxItem">
            <Border x:Name="ItemBd"
                    Background="{TemplateBinding Background}"
                    CornerRadius="6"
                    Padding="{TemplateBinding Padding}"
                    SnapsToDevicePixels="True">
              <ContentPresenter VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsHighlighted" Value="True">
                <Setter TargetName="ItemBd" Property="Background" Value="#24242C"/>
              </Trigger>
              <Trigger Property="IsSelected" Value="True">
                <Setter TargetName="ItemBd" Property="Background" Value="#2A1E17"/>
                <Setter Property="Foreground" Value="#E6AC72"/>
                <Setter Property="FontWeight" Value="SemiBold"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="DarkComboBox" TargetType="ComboBox">
      <Setter Property="Height" Value="32"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="BorderBrush" Value="#6A6A78"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="MaxDropDownHeight" Value="260"/>
      <Setter Property="IsEditable" Value="False"/>
      <Setter Property="ItemContainerStyle" Value="{StaticResource DarkComboBoxItem}"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ComboBox">
            <Grid>
              <ToggleButton x:Name="ToggleButton"
                            Focusable="False"
                            ClickMode="Press"
                            IsChecked="{Binding IsDropDownOpen, Mode=TwoWay, RelativeSource={RelativeSource TemplatedParent}}">
                <ToggleButton.Template>
                  <ControlTemplate TargetType="ToggleButton">
                    <Border x:Name="RootBd"
                            Background="#1F1F26"
                            BorderBrush="#6A6A78"
                            BorderThickness="1"
                            CornerRadius="9"
                            Cursor="Hand"
                            SnapsToDevicePixels="True">
                      <Grid>
                        <Grid.ColumnDefinitions>
                          <ColumnDefinition Width="*"/>
                          <ColumnDefinition Width="26"/>
                        </Grid.ColumnDefinitions>
                        <Path Grid.Column="1"
                              Data="M 0 0 L 4 4 L 8 0"
                              Stroke="#A8A8B3"
                              StrokeThickness="1.5"
                              HorizontalAlignment="Center"
                              VerticalAlignment="Center"/>
                      </Grid>
                    </Border>
                    <ControlTemplate.Triggers>
                      <Trigger Property="IsMouseOver" Value="True">
                        <Setter TargetName="RootBd" Property="BorderBrush" Value="#E6AC72"/>
                        <Setter TargetName="RootBd" Property="Background" Value="#24242C"/>
                      </Trigger>
                      <Trigger Property="IsChecked" Value="True">
                        <Setter TargetName="RootBd" Property="BorderBrush" Value="#E6AC72"/>
                      </Trigger>
                    </ControlTemplate.Triggers>
                  </ControlTemplate>
                </ToggleButton.Template>
              </ToggleButton>
              <ContentPresenter x:Name="ContentSite"
                                IsHitTestVisible="False"
                                Content="{TemplateBinding SelectionBoxItem}"
                                ContentTemplate="{TemplateBinding SelectionBoxItemTemplate}"
                                Margin="9,0,22,0"
                                VerticalAlignment="Center"
                                HorizontalAlignment="Left"/>
              <Popup x:Name="PART_Popup"
                     Placement="Bottom"
                     IsOpen="{TemplateBinding IsDropDownOpen}"
                     AllowsTransparency="True"
                     Focusable="False"
                     PopupAnimation="None">
                <Border MinWidth="{TemplateBinding ActualWidth}"
                        MaxHeight="{TemplateBinding MaxDropDownHeight}"
                        Margin="0,4,0,0"
                        CornerRadius="9"
                        Background="#1F1F26"
                        BorderBrush="#43434E"
                        BorderThickness="1"
                        Padding="4">
                  <ScrollViewer VerticalScrollBarVisibility="Auto"
                                HorizontalScrollBarVisibility="Disabled"
                                SnapsToDevicePixels="True">
                    <ItemsPresenter KeyboardNavigation.DirectionalNavigation="Contained"/>
                  </ScrollViewer>
                </Border>
              </Popup>
            </Grid>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="DarkEditableComboBox" TargetType="ComboBox">
      <Setter Property="Height" Value="32"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="BorderBrush" Value="#6A6A78"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="MaxDropDownHeight" Value="260"/>
      <Setter Property="IsEditable" Value="True"/>
      <Setter Property="IsTextSearchEnabled" Value="False"/>
      <Setter Property="ItemContainerStyle" Value="{StaticResource DarkComboBoxItem}"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ComboBox">
            <Grid>
              <Border x:Name="RootBorder"
                      Background="{TemplateBinding Background}"
                      BorderBrush="{TemplateBinding BorderBrush}"
                      BorderThickness="{TemplateBinding BorderThickness}"
                      CornerRadius="9"
                      SnapsToDevicePixels="True">
                <Grid>
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="28"/>
                  </Grid.ColumnDefinitions>
                  <TextBox x:Name="PART_EditableTextBox"
                           Grid.Column="0"
                           Background="Transparent"
                           Foreground="#FAFAFA"
                           CaretBrush="#E6AC72"
                           SelectionBrush="#C97A40"
                           BorderThickness="0"
                           Padding="10,0,4,0"
                           VerticalContentAlignment="Center"
                           FontSize="12.5"
                           IsReadOnly="{TemplateBinding IsReadOnly}">
                    <TextBox.Template>
                      <ControlTemplate TargetType="TextBox">
                        <ScrollViewer x:Name="PART_ContentHost"
                                      Focusable="False"
                                      HorizontalScrollBarVisibility="Hidden"
                                      VerticalScrollBarVisibility="Hidden"
                                      VerticalAlignment="Center"/>
                      </ControlTemplate>
                    </TextBox.Template>
                  </TextBox>
                  <ToggleButton x:Name="DropToggle"
                                Grid.Column="1"
                                Focusable="False"
                                ClickMode="Press"
                                Cursor="Hand"
                                IsChecked="{Binding IsDropDownOpen, Mode=TwoWay, RelativeSource={RelativeSource TemplatedParent}}">
                    <ToggleButton.Template>
                      <ControlTemplate TargetType="ToggleButton">
                        <Border Background="Transparent" CornerRadius="0,9,9,0">
                          <Path x:Name="Arrow"
                                Data="M 0 0 L 4 4 L 8 0"
                                Stroke="#A8A8B3"
                                StrokeThickness="1.5"
                                HorizontalAlignment="Center"
                                VerticalAlignment="Center"/>
                        </Border>
                        <ControlTemplate.Triggers>
                          <Trigger Property="IsMouseOver" Value="True">
                            <Setter TargetName="Arrow" Property="Stroke" Value="#FAFAFA"/>
                          </Trigger>
                        </ControlTemplate.Triggers>
                      </ControlTemplate>
                    </ToggleButton.Template>
                  </ToggleButton>
                </Grid>
              </Border>
              <Popup x:Name="PART_Popup"
                     Placement="Bottom"
                     IsOpen="{TemplateBinding IsDropDownOpen}"
                     AllowsTransparency="True"
                     Focusable="False"
                     PopupAnimation="None">
                <Border MinWidth="{TemplateBinding ActualWidth}"
                        MaxHeight="{TemplateBinding MaxDropDownHeight}"
                        Margin="0,4,0,0"
                        CornerRadius="9"
                        Background="#1F1F26"
                        BorderBrush="#43434E"
                        BorderThickness="1"
                        Padding="4">
                  <ScrollViewer VerticalScrollBarVisibility="Auto"
                                HorizontalScrollBarVisibility="Disabled"
                                SnapsToDevicePixels="True">
                    <ItemsPresenter KeyboardNavigation.DirectionalNavigation="Contained"/>
                  </ScrollViewer>
                </Border>
              </Popup>
            </Grid>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="RootBorder" Property="BorderBrush" Value="#E6AC72"/>
              </Trigger>
              <Trigger Property="IsKeyboardFocusWithin" Value="True">
                <Setter TargetName="RootBorder" Property="BorderBrush" Value="#E6AC72"/>
                <Setter TargetName="RootBorder" Property="Background" Value="#24242C"/>
              </Trigger>
              <Trigger Property="IsDropDownOpen" Value="True">
                <Setter TargetName="RootBorder" Property="BorderBrush" Value="#E6AC72"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="PrimaryButton" TargetType="Button">
      <Setter Property="Height" Value="32"/>
      <Setter Property="Padding" Value="12,0"/>
      <Setter Property="Background" Value="#C97A40"/>
      <Setter Property="Foreground" Value="#09090C"/>
      <Setter Property="BorderBrush" Value="#E6AC72"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontWeight" Value="Bold"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="BtnBd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="9"
                    Padding="{TemplateBinding Padding}"
                    SnapsToDevicePixels="True">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="BtnBd" Property="Background" Value="#D98B50"/>
              </Trigger>
              <Trigger Property="IsPressed" Value="True">
                <Setter TargetName="BtnBd" Property="Background" Value="#B56B34"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="BtnBd" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="SecondaryButton" TargetType="Button">
      <Setter Property="Height" Value="32"/>
      <Setter Property="Padding" Value="10,0"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="BorderBrush" Value="#43434E"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="BtnBd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="9"
                    Padding="{TemplateBinding Padding}"
                    SnapsToDevicePixels="True">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="BtnBd" Property="Background" Value="#24242C"/>
                <Setter TargetName="BtnBd" Property="BorderBrush" Value="#6A6A78"/>
              </Trigger>
              <Trigger Property="IsPressed" Value="True">
                <Setter TargetName="BtnBd" Property="Background" Value="#2A2A34"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="BtnBd" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="SubtleButton" TargetType="Button">
      <Setter Property="Height" Value="30"/>
      <Setter Property="Padding" Value="10,0"/>
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="BorderBrush" Value="Transparent"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontWeight" Value="Normal"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="BtnBd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="8"
                    Padding="{TemplateBinding Padding}"
                    SnapsToDevicePixels="True">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="BtnBd" Property="Background" Value="#24242C"/>
                <Setter TargetName="BtnBd" Property="BorderBrush" Value="#2F2F38"/>
                <Setter Property="Foreground" Value="#FAFAFA"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="BtnBd" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="SegmentButton" TargetType="Button">
      <Setter Property="Height" Value="30"/>
      <Setter Property="Padding" Value="12,0"/>
      <Setter Property="Background" Value="#1F1F26"/>
      <Setter Property="Foreground" Value="#A8A8B3"/>
      <Setter Property="BorderBrush" Value="#2F2F38"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="SegBd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="8"
                    Padding="{TemplateBinding Padding}"
                    SnapsToDevicePixels="True">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="SegBd" Property="Background" Value="#24242C"/>
                <Setter TargetName="SegBd" Property="BorderBrush" Value="#43434E"/>
                <Setter Property="Foreground" Value="#FAFAFA"/>
              </Trigger>
              <Trigger Property="Tag" Value="active">
                <Setter TargetName="SegBd" Property="Background" Value="#2A1E17"/>
                <Setter TargetName="SegBd" Property="BorderBrush" Value="#E6AC72"/>
                <Setter Property="Foreground" Value="#E6AC72"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="DarkCheckBox" TargetType="CheckBox">
      <Setter Property="Foreground" Value="#FAFAFA"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="VerticalAlignment" Value="Center"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="CheckBox">
            <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
              <Border x:Name="Box"
                      Width="16" Height="16"
                      CornerRadius="4"
                      Background="#1F1F26"
                      BorderBrush="#6A6A78"
                      BorderThickness="1"
                      VerticalAlignment="Center">
                <Path x:Name="CheckMark"
                      Data="M 3 8 L 6.5 11.5 L 13 4.5"
                      Stroke="#09090C"
                      StrokeThickness="2"
                      Visibility="Collapsed"/>
              </Border>
              <ContentPresenter Margin="8,0,0,0" VerticalAlignment="Center"/>
            </StackPanel>
            <ControlTemplate.Triggers>
              <Trigger Property="IsChecked" Value="True">
                <Setter TargetName="Box" Property="Background" Value="#E6AC72"/>
                <Setter TargetName="Box" Property="BorderBrush" Value="#E6AC72"/>
                <Setter TargetName="CheckMark" Property="Visibility" Value="Visible"/>
              </Trigger>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Box" Property="BorderBrush" Value="#E6AC72"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>

  <Grid x:Name="RootGrid" Background="#09090C">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/>
      <RowDefinition Height="52"/>
    </Grid.RowDefinitions>

    <!-- Band 1: CabeceraDePagina -->
    <Border Grid.Row="0" Background="#16161B" BorderBrush="#2F2F38" BorderThickness="0,0,0,1" Padding="20,12">
      <Grid>
        <Grid.ColumnDefinitions>
          <ColumnDefinition Width="*"/>
          <ColumnDefinition Width="Auto"/>
        </Grid.ColumnDefinitions>

        <StackPanel Grid.Column="0" VerticalAlignment="Center" Margin="0,0,10,0">
          <TextBlock x:Name="lblMiga" Text="SnetForever / Motores de IA" FontSize="11" FontWeight="SemiBold" Foreground="#E6AC72"/>
          <StackPanel Orientation="Horizontal" Margin="0,2,0,0" VerticalAlignment="Center">
            <TextBlock x:Name="lblTitulo" Text="Configurar motores" FontSize="17" FontWeight="Bold" Foreground="#FAFAFA" VerticalAlignment="Center"/>
            <TextBlock x:Name="lblVersion" Text="" FontSize="11.5" Foreground="#A8A8B3" Margin="8,2,0,0" VerticalAlignment="Center"/>
            <Border x:Name="pillJuegoBorder" Style="{StaticResource StatusPillBorder}" Padding="8,2" Margin="8,0,0,0">
              <TextBlock x:Name="lblJuegoPill" Style="{StaticResource StatusPillText}" TextTrimming="CharacterEllipsis" Text=""/>
            </Border>
          </StackPanel>
        </StackPanel>

        <StackPanel Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <TextBlock x:Name="lblIdioma" Text="Idioma:" Foreground="#A8A8B3" FontSize="12" VerticalAlignment="Center" Margin="0,0,6,0"/>
          <ComboBox x:Name="cmbIdioma" Style="{StaticResource DarkComboBox}" Width="104" Margin="0,0,6,0"/>
          <Button x:Name="btnComprobar" Style="{StaticResource SecondaryButton}" Content="Comprobar motores" Margin="0,0,6,0"/>
          <Button x:Name="btnProbar" Style="{StaticResource SecondaryButton}" Content="Probar respuesta IA" Margin="0,0,6,0"/>
          <Button x:Name="btnGuardar" Style="{StaticResource PrimaryButton}" Content="Guardar cambios"/>
        </StackPanel>
      </Grid>
    </Border>

    <!-- Band 2: Active Engine Segmented Pill Bar + Inline Status Strip -->
    <Grid Grid.Row="1" Margin="24,12,24,10" MinHeight="32">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="Auto"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>

      <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
        <TextBlock x:Name="lblMotorActivo" Text="Motor en uso:" Foreground="#A8A8B3" FontSize="12" FontWeight="SemiBold" VerticalAlignment="Center" Margin="0,0,10,0"/>
        <Button x:Name="btnMotorAuto" Style="{StaticResource SegmentButton}" Content="Auto" Margin="0,0,6,0"/>
        <Button x:Name="btnMotorAgy" Style="{StaticResource SegmentButton}" Content="AGY" Margin="0,0,6,0"/>
        <Button x:Name="btnMotorT3" Style="{StaticResource SegmentButton}" Content="T3 Code" Margin="0,0,6,0"/>
        <Button x:Name="btnMotorClaude" Style="{StaticResource SegmentButton}" Content="Claude Code" Margin="0,0,6,0"/>
        <Button x:Name="btnMotorCodex" Style="{StaticResource SegmentButton}" Content="ChatGPT (Codex)"/>
      </StackPanel>

      <Border x:Name="pnlBanner" Grid.Column="1" Margin="12,0,0,0" CornerRadius="9" BorderThickness="1" Padding="10,5" VerticalAlignment="Center" Visibility="Collapsed">
        <TextBlock x:Name="lblBanner" FontSize="12" TextTrimming="CharacterEllipsis" VerticalAlignment="Center"/>
      </Border>
    </Grid>

    <!-- Band 3: 2 x 2 Uniform Engine Cards Grid (Zero Scroll) -->
    <Grid Grid.Row="2" Margin="24,0,24,12">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="16"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>
      <Grid.RowDefinitions>
        <RowDefinition Height="*"/>
        <RowDefinition Height="16"/>
        <RowDefinition Height="*"/>
      </Grid.RowDefinitions>

      <!-- Card (0,0): AGY (Antigravity) -->
      <Border x:Name="cardAgy" Grid.Row="0" Grid.Column="0" Style="{StaticResource EngineCard}">
        <Grid>
          <Grid.RowDefinitions>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="*"/>
          </Grid.RowDefinitions>
          <StackPanel Grid.Row="0" Orientation="Horizontal" VerticalAlignment="Center">
            <TextBlock x:Name="lblAgyTitulo" Style="{StaticResource CardTitle}" Text="AGY (Antigravity)"/>
            <Border x:Name="pillAgyBorder" Style="{StaticResource StatusPillBorder}" Margin="10,0,0,0">
              <TextBlock x:Name="pillAgy" Style="{StaticResource StatusPillText}" Text="..."/>
            </Border>
            <TextBlock x:Name="lblAgyVer" Style="{StaticResource CardVersion}" Text=""/>
            <Border x:Name="badgeAgyActivo" Style="{StaticResource ActiveBadgeBorder}">
              <TextBlock x:Name="lblAgyActivo" Style="{StaticResource ActiveBadgeText}" Text="En uso"/>
            </Border>
          </StackPanel>
          <TextBlock x:Name="lblAgyHint" Grid.Row="1" Style="{StaticResource CardSubtitle}" Text=""/>
          <StackPanel Grid.Row="2" VerticalAlignment="Center">
            <TextBlock x:Name="lblAgyModelo" Style="{StaticResource FieldLabel}" Text="Modelo"/>
            <ComboBox x:Name="cmbAgyModelo" Style="{StaticResource DarkEditableComboBox}"/>
            <TextBlock x:Name="lblAgyRuta" Style="{StaticResource FieldLabel}" Text="Ruta del ejecutable (opcional)" Margin="0,10,0,5"/>
            <TextBox x:Name="txtAgyRuta" Style="{StaticResource DarkTextBox}"/>
          </StackPanel>
        </Grid>
      </Border>

      <!-- Card (0,1): T3 Code -->
      <Border x:Name="cardT3" Grid.Row="0" Grid.Column="2" Style="{StaticResource EngineCard}">
        <Grid>
          <Grid.RowDefinitions>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="*"/>
          </Grid.RowDefinitions>
          <Grid Grid.Row="0">
            <Grid.ColumnDefinitions>
              <ColumnDefinition Width="*"/>
              <ColumnDefinition Width="Auto"/>
            </Grid.ColumnDefinitions>
            <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
              <TextBlock x:Name="lblT3Titulo" Style="{StaticResource CardTitle}" Text="T3 Code"/>
              <Border x:Name="pillT3Border" Style="{StaticResource StatusPillBorder}" Margin="10,0,0,0">
                <TextBlock x:Name="pillT3" Style="{StaticResource StatusPillText}" Text="..."/>
              </Border>
              <TextBlock x:Name="lblT3Ver" Style="{StaticResource CardVersion}" Text=""/>
              <Border x:Name="badgeT3Activo" Style="{StaticResource ActiveBadgeBorder}">
                <TextBlock x:Name="lblT3Activo" Style="{StaticResource ActiveBadgeText}" Text="En uso"/>
              </Border>
            </StackPanel>
            <Button x:Name="btnVincularT3" Grid.Column="1" Style="{StaticResource SecondaryButton}" Height="26" Padding="10,0" FontSize="11.5" Content="Vincular T3 Code"/>
          </Grid>
          <TextBlock x:Name="lblT3Hint" Grid.Row="1" Style="{StaticResource CardSubtitle}" Text=""/>
          <StackPanel Grid.Row="2" VerticalAlignment="Center">
            <Grid>
              <Grid.ColumnDefinitions>
                <ColumnDefinition Width="*"/>
                <ColumnDefinition Width="10"/>
                <ColumnDefinition Width="*"/>
              </Grid.ColumnDefinitions>
              <StackPanel Grid.Column="0">
                <TextBlock x:Name="lblT3Proveedor" Style="{StaticResource FieldLabel}" Text="Suscripcion habilitada"/>
                <ComboBox x:Name="cmbT3Proveedor" Style="{StaticResource DarkEditableComboBox}"/>
              </StackPanel>
              <StackPanel Grid.Column="2">
                <TextBlock x:Name="lblT3Modelo" Style="{StaticResource FieldLabel}" Text="Modelo disponible"/>
                <ComboBox x:Name="cmbT3Modelo" Style="{StaticResource DarkEditableComboBox}"/>
              </StackPanel>
            </Grid>
            <Grid Margin="0,10,0,0">
              <Grid.ColumnDefinitions>
                <ColumnDefinition Width="*"/>
                <ColumnDefinition Width="8"/>
                <ColumnDefinition Width="*"/>
                <ColumnDefinition Width="8"/>
                <ColumnDefinition Width="*"/>
              </Grid.ColumnDefinitions>
              <StackPanel Grid.Column="0">
                <TextBlock x:Name="lblT3BaseDir" Style="{StaticResource FieldLabel}" Text="Carpeta base (~/.t3)"/>
                <TextBox x:Name="txtT3BaseDir" Style="{StaticResource DarkTextBox}"/>
              </StackPanel>
              <StackPanel Grid.Column="2">
                <TextBlock x:Name="lblT3Proyecto" Style="{StaticResource FieldLabel}" Text="Proyecto (opc.)"/>
                <TextBox x:Name="txtT3Proyecto" Style="{StaticResource DarkTextBox}"/>
              </StackPanel>
              <StackPanel Grid.Column="4">
                <TextBlock x:Name="lblT3Ruta" Style="{StaticResource FieldLabel}" Text="Ruta t3 (opc.)"/>
                <TextBox x:Name="txtT3Ruta" Style="{StaticResource DarkTextBox}"/>
              </StackPanel>
            </Grid>
          </StackPanel>
        </Grid>
      </Border>

      <!-- Card (1,0): Claude Code -->
      <Border x:Name="cardClaude" Grid.Row="2" Grid.Column="0" Style="{StaticResource EngineCard}">
        <Grid>
          <Grid.RowDefinitions>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="*"/>
          </Grid.RowDefinitions>
          <StackPanel Grid.Row="0" Orientation="Horizontal" VerticalAlignment="Center">
            <TextBlock x:Name="lblClaudeTitulo" Style="{StaticResource CardTitle}" Text="Claude Code"/>
            <Border x:Name="pillClaudeBorder" Style="{StaticResource StatusPillBorder}" Margin="10,0,0,0">
              <TextBlock x:Name="pillClaude" Style="{StaticResource StatusPillText}" Text="..."/>
            </Border>
            <TextBlock x:Name="lblClaudeVer" Style="{StaticResource CardVersion}" Text=""/>
            <Border x:Name="badgeClaudeActivo" Style="{StaticResource ActiveBadgeBorder}">
              <TextBlock x:Name="lblClaudeActivo" Style="{StaticResource ActiveBadgeText}" Text="En uso"/>
            </Border>
          </StackPanel>
          <TextBlock x:Name="lblClaudeHint" Grid.Row="1" Style="{StaticResource CardSubtitle}" Text=""/>
          <StackPanel Grid.Row="2" VerticalAlignment="Center">
            <TextBlock x:Name="lblClaudeModelo" Style="{StaticResource FieldLabel}" Text="Modelo"/>
            <ComboBox x:Name="cmbClaudeModelo" Style="{StaticResource DarkEditableComboBox}"/>
            <TextBlock x:Name="lblClaudeRuta" Style="{StaticResource FieldLabel}" Text="Ruta del ejecutable (opcional)" Margin="0,10,0,5"/>
            <TextBox x:Name="txtClaudeRuta" Style="{StaticResource DarkTextBox}"/>
          </StackPanel>
        </Grid>
      </Border>

      <!-- Card (1,1): ChatGPT (Codex) -->
      <Border x:Name="cardCodex" Grid.Row="2" Grid.Column="2" Style="{StaticResource EngineCard}">
        <Grid>
          <Grid.RowDefinitions>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="*"/>
          </Grid.RowDefinitions>
          <StackPanel Grid.Row="0" Orientation="Horizontal" VerticalAlignment="Center">
            <TextBlock x:Name="lblCodexTitulo" Style="{StaticResource CardTitle}" Text="ChatGPT (Codex)"/>
            <Border x:Name="pillCodexBorder" Style="{StaticResource StatusPillBorder}" Margin="10,0,0,0">
              <TextBlock x:Name="pillCodex" Style="{StaticResource StatusPillText}" Text="..."/>
            </Border>
            <TextBlock x:Name="lblCodexVer" Style="{StaticResource CardVersion}" Text=""/>
            <Border x:Name="badgeCodexActivo" Style="{StaticResource ActiveBadgeBorder}">
              <TextBlock x:Name="lblCodexActivo" Style="{StaticResource ActiveBadgeText}" Text="En uso"/>
            </Border>
          </StackPanel>
          <TextBlock x:Name="lblCodexHint" Grid.Row="1" Style="{StaticResource CardSubtitle}" Text=""/>
          <StackPanel Grid.Row="2" VerticalAlignment="Center">
            <TextBlock x:Name="lblCodexModelo" Style="{StaticResource FieldLabel}" Text="Modelo"/>
            <ComboBox x:Name="cmbCodexModelo" Style="{StaticResource DarkEditableComboBox}"/>
            <TextBlock x:Name="lblCodexRuta" Style="{StaticResource FieldLabel}" Text="Ruta del ejecutable (opcional)" Margin="0,10,0,5"/>
            <TextBox x:Name="txtCodexRuta" Style="{StaticResource DarkTextBox}"/>
          </StackPanel>
        </Grid>
      </Border>
    </Grid>

    <!-- Band 4: Footer Bar -->
    <Border Grid.Row="3" Background="#16161B" BorderBrush="#2F2F38" BorderThickness="0,1,0,0" Padding="24,0">
      <Grid>
        <Grid.ColumnDefinitions>
          <ColumnDefinition Width="Auto"/>
          <ColumnDefinition Width="*"/>
        </Grid.ColumnDefinitions>

        <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
          <CheckBox x:Name="chkInicio" Style="{StaticResource DarkCheckBox}" Content="Arrancar con Windows" Margin="0,0,22,0"/>
          <CheckBox x:Name="chkAutoAct" Style="{StaticResource DarkCheckBox}" Content="Actualizaciones automaticas" IsChecked="True"/>
        </StackPanel>

        <StackPanel Grid.Column="1" Orientation="Horizontal" HorizontalAlignment="Right" VerticalAlignment="Center">
          <Button x:Name="btnDatos" Style="{StaticResource SubtleButton}" Content="Carpeta de datos" Margin="6,0,0,0"/>
          <Button x:Name="btnGuias" Style="{StaticResource SubtleButton}" Content="Carpeta de guias" Margin="6,0,0,0"/>
          <Button x:Name="btnRegistro" Style="{StaticResource SubtleButton}" Content="Ver registro" Margin="6,0,0,0"/>
          <Button x:Name="btnActualizar" Style="{StaticResource SubtleButton}" Content="Buscar actualizaciones" Margin="6,0,0,0"/>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
'@

function TieneScrollPrincipal($nodo) {
  if ($null -eq $nodo) { return $false }
  if ($nodo -is [System.Windows.Controls.ScrollViewer]) { return $true }
  if ($nodo -is [System.Windows.Controls.ComboBox] -or $nodo -is [System.Windows.Controls.TextBox]) { return $false }
  foreach ($hijo in [System.Windows.LogicalTreeHelper]::GetChildren($nodo)) {
    if ($hijo -is [System.Windows.DependencyObject]) {
      if (TieneScrollPrincipal $hijo) { return $true }
    }
  }
  return $false
}

function Inicializar-VentanaConfig {
  if ($null -ne $script:ventana) { return $script:ventana }

  $sr = New-Object System.IO.StringReader($script:XAML_VENTANA)
  $xr = [System.Xml.XmlReader]::Create($sr)
  try {
    $w = [System.Windows.Markup.XamlReader]::Load($xr)
  } finally {
    $xr.Close()
    $sr.Dispose()
  }

  [System.Windows.Forms.Integration.ElementHost]::EnableModelessKeyboardInterop($w)

  $ico = CargarIconoWpf
  if ($null -ne $ico) { $w.Icon = $ico }

  $w.Add_PreviewKeyDown({
    param($sender, $e)
    if ($e.Key -eq [System.Windows.Input.Key]::Escape) {
      $sender.Hide()
      $e.Handled = $true
    }
  })

  $w.Add_Closing({
    param($sender, $e)
    if (-not $script:cerrandoApp) {
      $e.Cancel = $true
      $sender.Hide()
    }
  })

  $nombres = @(
    'RootGrid',
    'lblMiga', 'lblTitulo', 'lblVersion', 'pillJuegoBorder', 'lblJuegoPill',
    'lblIdioma', 'cmbIdioma', 'btnComprobar', 'btnProbar', 'btnGuardar',
    'lblMotorActivo', 'btnMotorAuto', 'btnMotorAgy', 'btnMotorT3', 'btnMotorClaude', 'btnMotorCodex',
    'pnlBanner', 'lblBanner',
    'cardAgy', 'lblAgyTitulo', 'pillAgyBorder', 'pillAgy', 'lblAgyVer', 'badgeAgyActivo', 'lblAgyActivo',
    'lblAgyHint', 'lblAgyModelo', 'cmbAgyModelo', 'lblAgyRuta', 'txtAgyRuta',
    'cardT3', 'lblT3Titulo', 'pillT3Border', 'pillT3', 'lblT3Ver', 'badgeT3Activo', 'lblT3Activo',
    'btnVincularT3', 'lblT3Hint', 'lblT3Proveedor', 'cmbT3Proveedor', 'lblT3Modelo', 'cmbT3Modelo',
    'lblT3BaseDir', 'txtT3BaseDir', 'lblT3Proyecto', 'txtT3Proyecto', 'lblT3Ruta', 'txtT3Ruta',
    'cardClaude', 'lblClaudeTitulo', 'pillClaudeBorder', 'pillClaude', 'lblClaudeVer', 'badgeClaudeActivo', 'lblClaudeActivo',
    'lblClaudeHint', 'lblClaudeModelo', 'cmbClaudeModelo', 'lblClaudeRuta', 'txtClaudeRuta',
    'cardCodex', 'lblCodexTitulo', 'pillCodexBorder', 'pillCodex', 'lblCodexVer', 'badgeCodexActivo', 'lblCodexActivo',
    'lblCodexHint', 'lblCodexModelo', 'cmbCodexModelo', 'lblCodexRuta', 'txtCodexRuta',
    'chkInicio', 'chkAutoAct', 'btnDatos', 'btnGuias', 'btnRegistro', 'btnActualizar'
  )

  $u = @{}
  foreach ($n in $nombres) {
    $u[$n] = $w.FindName($n)
  }

  $u.tarjetas = @{ agy = $u.cardAgy; t3 = $u.cardT3; claude = $u.cardClaude; codex = $u.cardCodex }
  $u.pills = @{ agy = $u.pillAgy; t3 = $u.pillT3; claude = $u.pillClaude; codex = $u.pillCodex }
  $u.pillBorders = @{ agy = $u.pillAgyBorder; t3 = $u.pillT3Border; claude = $u.pillClaudeBorder; codex = $u.pillCodexBorder }
  $u.versiones = @{ agy = $u.lblAgyVer; t3 = $u.lblT3Ver; claude = $u.lblClaudeVer; codex = $u.lblCodexVer }
  $u.hints = @{ agy = $u.lblAgyHint; t3 = $u.lblT3Hint; claude = $u.lblClaudeHint; codex = $u.lblCodexHint }
  $u.badgesActivo = @{ agy = $u.badgeAgyActivo; t3 = $u.badgeT3Activo; claude = $u.badgeClaudeActivo; codex = $u.badgeCodexActivo }
  $u.labelsActivo = @{ agy = $u.lblAgyActivo; t3 = $u.lblT3Activo; claude = $u.lblClaudeActivo; codex = $u.lblCodexActivo }
  $u.segMotores = @{
    auto = $u.btnMotorAuto
    agy = $u.btnMotorAgy
    t3 = $u.btnMotorT3
    claude = $u.btnMotorClaude
    codex = $u.btnMotorCodex
  }

  $script:ui = $u

  # Language combo
  foreach ($op in @('Auto', 'Espanol', 'English')) { [void]$u.cmbIdioma.Items.Add($op) }
  $u.cmbIdioma.SelectedIndex = 0
  $u.cmbIdioma.Add_SelectionChanged({
    if ($script:actualizandoUi) { return }
    $idx = $script:ui.cmbIdioma.SelectedIndex
    if ($idx -ge 0 -and $idx -lt $script:CODIGOS_IDIOMA.Count) {
      EnviarUi @{ accion = 'cambiar_idioma'; valor = $script:CODIGOS_IDIOMA[$idx] }
    }
  })

  # Segmented engine buttons
  $u.btnMotorAuto.Add_Click({
    if ($script:actualizandoUi) { return }
    ActualizarSegmentosMotor 'auto'
    EnviarUi @{ accion = 'elegir_motor'; valor = 'auto' }
  })
  $u.btnMotorAgy.Add_Click({
    if ($script:actualizandoUi) { return }
    ActualizarSegmentosMotor 'agy'
    EnviarUi @{ accion = 'elegir_motor'; valor = 'agy' }
  })
  $u.btnMotorT3.Add_Click({
    if ($script:actualizandoUi) { return }
    ActualizarSegmentosMotor 't3'
    EnviarUi @{ accion = 'elegir_motor'; valor = 't3' }
  })
  $u.btnMotorClaude.Add_Click({
    if ($script:actualizandoUi) { return }
    ActualizarSegmentosMotor 'claude'
    EnviarUi @{ accion = 'elegir_motor'; valor = 'claude' }
  })
  $u.btnMotorCodex.Add_Click({
    if ($script:actualizandoUi) { return }
    ActualizarSegmentosMotor 'codex'
    EnviarUi @{ accion = 'elegir_motor'; valor = 'codex' }
  })
  ActualizarSegmentosMotor 'auto'

  # Header actions
  $u.btnComprobar.Add_Click({ EnviarUi @{ accion = 'comprobar' } })
  $u.btnProbar.Add_Click({ EnviarUi @{ accion = 'probar_ia_ventana' } })
  $u.btnGuardar.Add_Click({
    $script:camposSucios = $false
    $cfg = RecogerConfigMotores
    $cfg['accion'] = 'guardar_config_motores'
    EnviarUi $cfg
  })

  # T3 link & cascading subscription -> model
  $u.btnVincularT3.Add_Click({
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

  $u.cmbT3Proveedor.Add_SelectionChanged({
    if ($script:actualizandoUi) { return }
    $script:camposSucios = $true
    $idx = $script:ui.cmbT3Proveedor.SelectedIndex
    if ($idx -ge 0 -and $idx -lt $script:ui.cmbT3Proveedor.Items.Count) {
      $script:ui.cmbT3Proveedor.Text = [string]$script:ui.cmbT3Proveedor.Items[$idx]
    }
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

  foreach ($cb in @($u.cmbAgyModelo, $u.cmbT3Modelo, $u.cmbClaudeModelo, $u.cmbCodexModelo)) {
    $cb.Add_SelectionChanged({
      param($sender, $e)
      if ($script:actualizandoUi) { return }
      $script:camposSucios = $true
      $idx = $sender.SelectedIndex
      if ($idx -ge 0 -and $idx -lt $sender.Items.Count) {
        $sender.Text = [string]$sender.Items[$idx]
      }
    })
  }

  foreach ($tb in @($u.txtAgyRuta, $u.txtT3Ruta, $u.txtT3BaseDir, $u.txtT3Proyecto, $u.txtClaudeRuta, $u.txtCodexRuta)) {
    $tb.Add_TextChanged({
      if (-not $script:actualizandoUi) { $script:camposSucios = $true }
    })
  }

  # Footer checkboxes & actions
  $u.chkInicio.Add_Checked({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_inicio'; valor = $true }
  })
  $u.chkInicio.Add_Unchecked({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_inicio'; valor = $false }
  })
  $u.chkAutoAct.Add_Checked({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_auto_actualizar'; valor = $true }
  })
  $u.chkAutoAct.Add_Unchecked({
    if ($script:actualizandoUi) { return }
    EnviarUi @{ accion = 'cambiar_auto_actualizar'; valor = $false }
  })

  $u.btnDatos.Add_Click({ EnviarUi @{ accion = 'abrir_datos' } })
  $u.btnGuias.Add_Click({ EnviarUi @{ accion = 'abrir_guias' } })
  $u.btnRegistro.Add_Click({ EnviarUi @{ accion = 'abrir_registro' } })
  $u.btnActualizar.Add_Click({ EnviarUi @{ accion = 'buscar_actualizaciones' } })

  $script:ventana = $w
  if ($null -ne $script:ultimoUi) { Aplicar-EstadoVentana $script:ultimoUi }
  return $w
}

function Mostrar-VentanaConfig {
  $v = Inicializar-VentanaConfig
  $v.Show()
  if ($v.WindowState -eq [System.Windows.WindowState]::Minimized) {
    $v.WindowState = [System.Windows.WindowState]::Normal
  }
  [void]$v.Activate()
  $v.Topmost = $true
  $v.Topmost = $false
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

    # Band 1: Header
    $v.Title = TextoSeguro $tx 'ventanaTitulo' 'SnetForever'
    $script:ui.lblMiga.Text = TextoSeguro $tx 'miga' 'SnetForever / Motores de IA'
    $script:ui.lblTitulo.Text = TextoSeguro $tx 'tituloPagina' (TextoSeguro $tx 'titulo' 'Configurar motores')
    $script:ui.lblVersion.Text = if ($datos.version) { "v$($datos.version)" } else { '' }

    if ($null -ne $datos.juego) {
      $txtJuego = TextoSeguro $datos.juego 'texto' ''
      $script:ui.lblJuegoPill.Text = $txtJuego
      $estJuego = [string]$datos.juego.estado
      AplicarEstiloPill $script:ui.pillJuegoBorder $script:ui.lblJuegoPill $estJuego
      $script:ui.pillJuegoBorder.Visibility = if ($txtJuego -ne '') { [System.Windows.Visibility]::Visible } else { [System.Windows.Visibility]::Collapsed }
    }

    $script:ui.lblIdioma.Text = TextoSeguro $tx 'idioma' 'Idioma:'
    $opcIdioma = @(
      (TextoSeguro $tx 'idiomaAuto' 'Auto'),
      (TextoSeguro $tx 'idiomaEs' 'Espanol'),
      (TextoSeguro $tx 'idiomaEn' 'English')
    )
    $script:ui.cmbIdioma.Items.Clear()
    foreach ($it in $opcIdioma) { [void]$script:ui.cmbIdioma.Items.Add([string]$it) }
    $idxIdioma = [Array]::IndexOf($script:CODIGOS_IDIOMA, [string]$datos.idioma)
    if ($idxIdioma -lt 0) { $idxIdioma = 0 }
    $script:ui.cmbIdioma.SelectedIndex = $idxIdioma

    $comprobando = ($datos.comprobando -eq $true)
    $probando = ($datos.probando -eq $true)
    $vinculandoT3 = ($datos.vinculandoT3 -eq $true)
    $script:ui.btnComprobar.Content = if ($comprobando) { TextoSeguro $tx 'comprobandoBtn' 'Comprobando...' } else { TextoSeguro $tx 'comprobarBtn' 'Comprobar motores' }
    $script:ui.btnComprobar.IsEnabled = (-not $comprobando)
    $script:ui.btnProbar.Content = if ($probando) { TextoSeguro $tx 'probandoBtn' 'Probando...' } else { TextoSeguro $tx 'probarBtn' 'Probar respuesta IA' }
    $script:ui.btnProbar.IsEnabled = (-not $probando)
    $script:ui.btnGuardar.Content = TextoSeguro $tx 'guardarBtn' 'Guardar cambios'

    # Band 2: Active engine segmented pill bar + inline banner
    $script:ui.lblMotorActivo.Text = TextoSeguro $tx 'motorEnUso' (TextoSeguro $tx 'motorActivo' 'Motor en uso:')
    $script:ui.btnMotorAuto.Content = TextoSeguro $tx 'motorAuto' 'Automatico'
    $script:ui.btnMotorAgy.Content = TextoSeguro $tx 'motorAgyPill' 'AGY'
    $script:ui.btnMotorT3.Content = TextoSeguro $tx 'motorT3' 'T3 Code'
    $script:ui.btnMotorClaude.Content = TextoSeguro $tx 'motorClaude' 'Claude Code'
    $script:ui.btnMotorCodex.Content = TextoSeguro $tx 'motorCodex' 'ChatGPT (Codex)'
    ActualizarSegmentosMotor ([string]$datos.motorElegido)

    if ($null -ne $datos.banner -and [string]$datos.banner.texto -ne '') {
      $bTxt = [string]$datos.banner.texto
      $script:ui.lblBanner.Text = $bTxt
      $script:ui.pnlBanner.ToolTip = $bTxt
      switch ([string]$datos.banner.tipo) {
        'ok' {
          $script:ui.pnlBanner.Background = $script:BRUSH.pillOkBg
          $script:ui.pnlBanner.BorderBrush = $script:BRUSH.pillOkBorder
          $script:ui.lblBanner.Foreground = $script:BRUSH.pillOkFg
        }
        'aviso' {
          $script:ui.pnlBanner.Background = $script:BRUSH.pillWarnBg
          $script:ui.pnlBanner.BorderBrush = $script:BRUSH.pillWarnBorder
          $script:ui.lblBanner.Foreground = $script:BRUSH.pillWarnFg
        }
        'error' {
          $script:ui.pnlBanner.Background = $script:BRUSH.bannerErrBg
          $script:ui.pnlBanner.BorderBrush = $script:BRUSH.bannerErrBorder
          $script:ui.lblBanner.Foreground = $script:BRUSH.bannerErrFg
        }
        default {
          $script:ui.pnlBanner.Background = $script:BRUSH.bannerInfoBg
          $script:ui.pnlBanner.BorderBrush = $script:BRUSH.bannerInfoBorder
          $script:ui.lblBanner.Foreground = $script:BRUSH.bannerInfoFg
        }
      }
      $script:ui.pnlBanner.Visibility = [System.Windows.Visibility]::Visible
    } else {
      $script:ui.lblBanner.Text = ''
      $script:ui.pnlBanner.ToolTip = $null
      $script:ui.pnlBanner.Visibility = [System.Windows.Visibility]::Collapsed
    }

    # Band 3: 2 x 2 Engine card labels & badges
    $script:ui.lblAgyTitulo.Text = TextoSeguro $tx 'motorAgy' 'AGY (Antigravity)'
    $script:ui.lblT3Titulo.Text = TextoSeguro $tx 'motorT3' 'T3 Code'
    $script:ui.lblClaudeTitulo.Text = TextoSeguro $tx 'motorClaude' 'Claude Code'
    $script:ui.lblCodexTitulo.Text = TextoSeguro $tx 'motorCodex' 'ChatGPT (Codex)'

    $lblRutaCorto = TextoSeguro $tx 'campoRutaCorto' (TextoSeguro $tx 'campoRuta' 'Ruta del ejecutable (opcional)')
    $script:ui.lblAgyRuta.Text = $lblRutaCorto
    $script:ui.lblClaudeRuta.Text = $lblRutaCorto
    $script:ui.lblCodexRuta.Text = $lblRutaCorto

    $script:ui.lblAgyModelo.Text = TextoSeguro $tx 'campoModelo' (TextoSeguro $tx 'campoModeloAgy' 'Modelo')
    $script:ui.lblClaudeModelo.Text = TextoSeguro $tx 'campoModeloClaude' 'Modelo'
    $script:ui.lblCodexModelo.Text = TextoSeguro $tx 'campoModeloCodex' 'Modelo'

    $script:ui.lblT3Proveedor.Text = TextoSeguro $tx 'campoProveedorT3' 'Suscripcion habilitada'
    $script:ui.lblT3Modelo.Text = TextoSeguro $tx 'campoModeloT3' 'Modelo disponible'
    $script:ui.lblT3BaseDir.Text = TextoSeguro $tx 'campoBaseDirT3Corto' (TextoSeguro $tx 'campoBaseDirT3' 'Carpeta base (~/.t3)')
    $script:ui.lblT3Proyecto.Text = TextoSeguro $tx 'campoProyectoT3Corto' (TextoSeguro $tx 'campoProyectoT3' 'Proyecto (opc.)')
    $script:ui.lblT3Ruta.Text = TextoSeguro $tx 'campoRutaT3Corto' 'Ruta t3 (opc.)'
    $script:ui.btnVincularT3.Content = if ($vinculandoT3) { TextoSeguro $tx 'vinculandoT3Btn' 'Vinculando...' } else { TextoSeguro $tx 'vincularT3Btn' 'Vincular T3 Code' }
    $script:ui.btnVincularT3.IsEnabled = (-not $vinculandoT3)

    $activo = [string]$datos.motorActivo
    $etqActivo = TextoSeguro $tx 'activoInsignia' 'En uso'
    $estadosTx = if ($null -ne $tx -and $null -ne $tx.estados) { $tx.estados } else { $null }
    foreach ($k in $script:MOTORES_UI) {
      $info = if ($null -ne $datos.motores) { $datos.motores.$k } else { $null }
      $est = if ($null -ne $info -and $info.estado) { [string]$info.estado } else { 'desconocido' }
      $etiquetaEst = TextoSeguro $estadosTx $est $est

      $pillTxt = $script:ui.pills[$k]
      $pillBdr = $script:ui.pillBorders[$k]
      $pillTxt.Text = $etiquetaEst
      AplicarEstiloPill $pillBdr $pillTxt $est

      $script:ui.versiones[$k].Text = if ($null -ne $info -and $info.version) { "v$($info.version)" } else { '' }

      $hint = if ($null -ne $info -and $info.motivo) { [string]$info.motivo } else { '' }
      $script:ui.hints[$k].Text = $hint
      $script:ui.hints[$k].ToolTip = if ($hint -ne '') { $hint } else { $null }

      $card = $script:ui.tarjetas[$k]
      $esActivo = ($activo -eq $k)
      if ($esActivo) {
        $card.BorderBrush = $script:BRUSH.accent
        $card.BorderThickness = New-Object System.Windows.Thickness(1.5)
        $script:ui.labelsActivo[$k].Text = $etqActivo
        $script:ui.badgesActivo[$k].Visibility = [System.Windows.Visibility]::Visible
      } else {
        $card.BorderBrush = $script:BRUSH.border
        $card.BorderThickness = New-Object System.Windows.Thickness(1)
        $script:ui.badgesActivo[$k].Visibility = [System.Windows.Visibility]::Collapsed
      }
    }

    if ($null -ne $datos.motores) {
      # AGY
      if ($null -ne $datos.motores.agy) {
        ActualizarTextBoxSeguro 'agy.ruta' $script:ui.txtAgyRuta ([string]$datos.motores.agy.ruta) $forzar
        $srvAgyMod = [string]$datos.motores.agy.modelo
        $antAgyMod = if ($script:valoresServidor.ContainsKey('agy.modelo')) { [string]$script:valoresServidor['agy.modelo'] } else { $null }
        $cambioAgyMod = ($antAgyMod -ne $srvAgyMod)
        $script:valoresServidor['agy.modelo'] = $srvAgyMod
        $deseadoAgyMod = if ($forzar -or -not $script:uiInicializada -or ($cambioAgyMod -and -not $script:ui.cmbAgyModelo.IsKeyboardFocusWithin)) { $srvAgyMod } else { ResolverValorAgyModelo }
        $catAgy = if ($null -ne $datos.motores.agy.catalogoModelos) { @($datos.motores.agy.catalogoModelos) } elseif ($null -ne $datos.motores.agy.modelos) { @($datos.motores.agy.modelos) } else { @() }
        $etqAgyAuto = TextoSeguro $tx 'modeloAgyAuto' 'Automatico (por defecto de AGY)'
        $script:agyModeloIds = PoblarComboSimple $script:ui.cmbAgyModelo $catAgy $etqAgyAuto $deseadoAgyMod
      }

      # T3 Code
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
        $deseadoT3Prov = if ($forzar -or -not $script:uiInicializada -or ($cambioT3Prov -and -not $script:ui.cmbT3Proveedor.IsKeyboardFocusWithin)) { $srvT3Prov } else { ResolverValorT3Proveedor }

        $srvT3Mod = [string]$datos.motores.t3.modelo
        $antT3Mod = if ($script:valoresServidor.ContainsKey('t3.modelo')) { [string]$script:valoresServidor['t3.modelo'] } else { $null }
        $cambioT3Mod = ($antT3Mod -ne $srvT3Mod)
        $script:valoresServidor['t3.modelo'] = $srvT3Mod
        $actualT3Sel = ResolverValorT3Modelo
        $deseadoT3Mod = if ($forzar -or -not $script:uiInicializada -or ($cambioT3Mod -and -not $script:ui.cmbT3Modelo.IsKeyboardFocusWithin)) { $srvT3Mod } else { [string]$actualT3Sel.modelo }

        PoblarComboT3Suscripciones $script:t3SuscripcionesDatos $tx $deseadoT3Prov
        PoblarComboT3Modelos $deseadoT3Prov $tx $deseadoT3Mod
      }

      # Claude Code
      if ($null -ne $datos.motores.claude) {
        ActualizarTextBoxSeguro 'claude.ruta' $script:ui.txtClaudeRuta ([string]$datos.motores.claude.ruta) $forzar
        $srvClaudeMod = [string]$datos.motores.claude.modelo
        $antClaudeMod = if ($script:valoresServidor.ContainsKey('claude.modelo')) { [string]$script:valoresServidor['claude.modelo'] } else { $null }
        $cambioClaudeMod = ($antClaudeMod -ne $srvClaudeMod)
        $script:valoresServidor['claude.modelo'] = $srvClaudeMod
        $deseadoClaudeMod = if ($forzar -or -not $script:uiInicializada -or ($cambioClaudeMod -and -not $script:ui.cmbClaudeModelo.IsKeyboardFocusWithin)) { $srvClaudeMod } else { ResolverValorClaudeModelo }
        $catClaude = if ($null -ne $datos.motores.claude.catalogoModelos) { @($datos.motores.claude.catalogoModelos) } elseif ($null -ne $datos.motores.claude.modelos) { @($datos.motores.claude.modelos) } else { @() }
        $etqClaudeAuto = TextoSeguro $tx 'modeloClaudeAuto' 'Automatico / Rapido (Haiku)'
        $script:claudeModeloIds = PoblarComboSimple $script:ui.cmbClaudeModelo $catClaude $etqClaudeAuto $deseadoClaudeMod
      }

      # ChatGPT (Codex)
      if ($null -ne $datos.motores.codex) {
        ActualizarTextBoxSeguro 'codex.ruta' $script:ui.txtCodexRuta ([string]$datos.motores.codex.ruta) $forzar
        $srvCodexMod = [string]$datos.motores.codex.modelo
        $antCodexMod = if ($script:valoresServidor.ContainsKey('codex.modelo')) { [string]$script:valoresServidor['codex.modelo'] } else { $null }
        $cambioCodexMod = ($antCodexMod -ne $srvCodexMod)
        $script:valoresServidor['codex.modelo'] = $srvCodexMod
        $deseadoCodexMod = if ($forzar -or -not $script:uiInicializada -or ($cambioCodexMod -and -not $script:ui.cmbCodexModelo.IsKeyboardFocusWithin)) { $srvCodexMod } else { ResolverValorCodexModelo }
        $catCodex = if ($null -ne $datos.motores.codex.catalogoModelos) { @($datos.motores.codex.catalogoModelos) } elseif ($null -ne $datos.motores.codex.modelos) { @($datos.motores.codex.modelos) } else { @() }
        $etqCodexAuto = TextoSeguro $tx 'modeloCodexAuto' 'Automatico (por defecto de ChatGPT)'
        $script:codexModeloIds = PoblarComboSimple $script:ui.cmbCodexModelo $catCodex $etqCodexAuto $deseadoCodexMod
      }
    }

    # Band 4: Footer
    $script:ui.chkInicio.Content = TextoSeguro $tx 'inicioWindows' 'Arrancar con Windows'
    $script:ui.chkAutoAct.Content = TextoSeguro $tx 'autoActualizar' 'Actualizaciones automaticas'
    $script:ui.chkInicio.IsChecked = ($datos.inicio -eq $true)
    $script:ui.chkAutoAct.IsChecked = ($datos.autoActualizar -ne $false)

    $script:ui.btnDatos.Content = TextoSeguro $tx 'abrirDatos' 'Carpeta de datos'
    $script:ui.btnGuias.Content = TextoSeguro $tx 'abrirGuias' 'Carpeta de guias'
    $script:ui.btnRegistro.Content = TextoSeguro $tx 'abrirRegistro' 'Ver registro'
    $script:ui.btnActualizar.Content = TextoSeguro $tx 'buscarActualizaciones' 'Buscar actualizaciones'

    $tips = if ($null -ne $tx -and $null -ne $tx.tooltips) { $tx.tooltips } else { $null }
    if ($null -ne $tips) {
      $script:ui.cmbIdioma.ToolTip = TextoSeguro $tips 'idioma' ''
      $tipMotor = TextoSeguro $tips 'motor' ''
      foreach ($k in $script:CODIGOS_MOTOR) { $script:ui.segMotores[$k].ToolTip = $tipMotor }
      $script:ui.btnComprobar.ToolTip = TextoSeguro $tips 'comprobar' ''
      $script:ui.btnProbar.ToolTip = TextoSeguro $tips 'probar' ''
      $script:ui.btnVincularT3.ToolTip = TextoSeguro $tips 'vincularT3' ''
      $script:ui.btnGuardar.ToolTip = TextoSeguro $tips 'guardar' ''
    }

    $script:uiInicializada = $true
  } finally {
    $script:actualizandoUi = $false
  }
}

function Aplicar-AccionPruebaVentana($m) {
  $null = Inicializar-VentanaConfig
  switch ([string]$m.accion) {
    'seleccionar_motor' {
      ActualizarSegmentosMotor ([string]$m.valor)
    }
    'seleccionar_agy_modelo' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbAgyModelo.Items.Count) {
        $script:ui.cmbAgyModelo.SelectedIndex = $i
        $script:ui.cmbAgyModelo.Text = [string]$script:ui.cmbAgyModelo.Items[$i]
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
        $script:ui.cmbT3Modelo.Text = [string]$script:ui.cmbT3Modelo.Items[$i]
      }
    }
    'seleccionar_claude_modelo' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbClaudeModelo.Items.Count) {
        $script:ui.cmbClaudeModelo.SelectedIndex = $i
        $script:ui.cmbClaudeModelo.Text = [string]$script:ui.cmbClaudeModelo.Items[$i]
      }
    }
    'seleccionar_codex_modelo' {
      $i = [int]$m.indice
      if ($i -ge 0 -and $i -lt $script:ui.cmbCodexModelo.Items.Count) {
        $script:ui.cmbCodexModelo.SelectedIndex = $i
        $script:ui.cmbCodexModelo.Text = [string]$script:ui.cmbCodexModelo.Items[$i]
      }
    }
  }
}

function Resumen-VentanaPrueba {
  $v = Inicializar-VentanaConfig
  $t3Sel = ResolverValorT3Modelo
  $segActivo = $script:ui.segMotores[$script:motorElegidoCodigo]
  $motorTexto = if ($null -ne $segActivo) { [string]$segActivo.Content } else { '' }
  return @{
    t = 'ventana_lista'
    wpf = ($v -is [System.Windows.Window])
    sinScroll = (-not (TieneScrollPrincipal $script:ui.RootGrid))
    titulo = [string]$v.Title
    miga = [string]$script:ui.lblMiga.Text
    juego = [string]$script:ui.lblJuegoPill.Text
    idioma = [string]$script:ui.cmbIdioma.SelectedItem
    motor = $motorTexto
    motorCodigo = [string]$script:motorElegidoCodigo
    comprobar = [string]$script:ui.btnComprobar.Content
    probar = [string]$script:ui.btnProbar.Content
    guardar = [string]$script:ui.btnGuardar.Content
    vincularT3 = [string]$script:ui.btnVincularT3.Content
    banner = [string]$script:ui.lblBanner.Text
    inicio = ($script:ui.chkInicio.IsChecked -eq $true)
    autoActualizar = ($script:ui.chkAutoAct.IsChecked -eq $true)
    estados = @{
      agy = [string]$script:ui.pillAgy.Text
      t3 = [string]$script:ui.pillT3.Text
      claude = [string]$script:ui.pillClaude.Text
      codex = [string]$script:ui.pillCodex.Text
    }
    activos = @{
      agy = ($script:ui.badgeAgyActivo.Visibility -eq [System.Windows.Visibility]::Visible)
      t3 = ($script:ui.badgeT3Activo.Visibility -eq [System.Windows.Visibility]::Visible)
      claude = ($script:ui.badgeClaudeActivo.Visibility -eq [System.Windows.Visibility]::Visible)
      codex = ($script:ui.badgeCodexActivo.Visibility -eq [System.Windows.Visibility]::Visible)
    }
    hints = @{
      agy = [string]$script:ui.lblAgyHint.Text
      t3 = [string]$script:ui.lblT3Hint.Text
      claude = [string]$script:ui.lblClaudeHint.Text
      codex = [string]$script:ui.lblCodexHint.Text
    }
    colores = @{
      agy = ColorHexDeBrocha $script:ui.pillAgyBorder.Background
      t3 = ColorHexDeBrocha $script:ui.pillT3Border.Background
      claude = ColorHexDeBrocha $script:ui.pillClaudeBorder.Background
      codex = ColorHexDeBrocha $script:ui.pillCodexBorder.Background
    }
    campos = @{
      agyRuta = [string]$script:ui.txtAgyRuta.Text
      agyModelo = [string](ResolverValorAgyModelo)
      t3BaseDir = [string]$script:ui.txtT3BaseDir.Text
      t3Proyecto = [string]$script:ui.txtT3Proyecto.Text
      t3Ruta = [string]$script:ui.txtT3Ruta.Text
      claudeRuta = [string]$script:ui.txtClaudeRuta.Text
      claudeModelo = [string](ResolverValorClaudeModelo)
      codexRuta = [string]$script:ui.txtCodexRuta.Text
      codexModelo = [string](ResolverValorCodexModelo)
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
      claudeModeloTexto = [string]$script:ui.cmbClaudeModelo.Text
      claudeModelos = @($script:ui.cmbClaudeModelo.Items | ForEach-Object { [string]$_ })
      codexModeloTexto = [string]$script:ui.cmbCodexModelo.Text
      codexModelos = @($script:ui.cmbCodexModelo.Items | ForEach-Object { [string]$_ })
    }
    configRecogida = RecogerConfigMotores
  }
}

function Cerrar-VentanaConfig {
  $script:cerrandoApp = $true
  if ($null -ne $script:ventana) {
    try {
      $script:ventana.Close()
    } catch { }
    $script:ventana = $null
  }
}
