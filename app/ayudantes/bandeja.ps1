# Ayudante de la bandeja y ventana de ajustes de SnetForever. Solo es el icono, su menu y la ventana WinForms: la logica esta en JavaScript.
#
# Un NotifyIcon (el icono de SnetForever de app\recursos, normal, de aviso o de error segun el estado) con un menu contextual:
#   "Configurar motores..." (en negrita, abre la ventana de ajustes; tambien clic izquierdo o doble clic en el icono),
#   lineas de estado (desactivadas), "Comprobar motores de IA", el submenu "Motor" (Automatico, AGY (Antigravity),
#   T3 Code, Claude Code, ChatGPT (Codex), con una marca en el elegido), "Abrir el registro", "Abrir la carpeta de datos",
#   "Abrir la carpeta de guias", "Anadir enlace (del portapapeles)", "Actualizar los enlaces" (biblioteca de guias),
#   "Arrancar con Windows" (con una marca si el acceso directo de la carpeta Inicio existe) y antes de "Salir":
#   "Buscar actualizaciones", "Actualizacion: ..." (desactivada), el submenu "Enviar avisos de fallo (N)" (desactivado
#   con N = 0: "Guardar en un archivo", "Copiar al portapapeles" y "Abrir una incidencia en GitHub") y "Version ..." (desactivada).
# Los textos del menu llegan en -Textos (JSON en UTF-8 y base64, de textos.mjs) y se pueden actualizar en vivo con {"t":"textos","menu":{...}}.
# Este archivo es solo ASCII de 7 bits (PowerShell 5.1 lee sin BOM como ANSI): nada de acentos aqui.
#
# Entrada (stdin, una linea JSON por mensaje; un Timer de WinForms de 200 ms mira un ReadLineAsync):
#   {"t":"estado","texto","icono":"ok|aviso|error","lineas":[...hasta 3],"tooltip"}   texto = primera linea de estado;
#                                                      el tooltip no pasa de 63 caracteres (limite de Windows)
#   {"t":"motor","valor":"auto|agy|t3|claude|codex"}   pone la marca del submenu "Motor"
#   {"t":"globo","titulo","texto"}                     un aviso de globo
#   {"t":"entradas","actualizacion","avisos":N,"version"}  las entradas de actualizaciones, avisos y version
#   {"t":"inicio","valor":true|false}                  pone la marca de "Arrancar con Windows"
#   {"t":"textos","menu":{...}}                        actualiza en vivo todos los textos del menu (cambio de idioma)
#   {"t":"ui","datos":{...}}                           actualiza el estado y textos de la ventana de ajustes
#   {"t":"abrir_ventana"}                              abre y enfoca la ventana de ajustes
#   {"t":"salir"}                                      quita el icono, cierra la ventana y termina (tambien al cerrarse stdin)
# Salida (stdout): {"t":"listo"}, {"t":"menu","accion":...[,"valor"]} y {"t":"ui","accion":...}.
# Termina tambien cuando termina el proceso -PadrePid (se guarda su handle al empezar: un PID reutilizado no cuenta).
# Con -Prueba: monta el menu (con el icono sin mostrar), aplica los mensajes de -PruebaMensajes (lineas JSON en UTF-8 y
# base64, como los de stdin; solo para las pruebas), escribe {"t":"listo"} y {"t":"entradas_listas","n":...} (y con
# -PruebaVentana o un mensaje "ui", tambien {"t":"ventana_lista",...}) y sale con 0.
param(
  [int]$PadrePid = 0,
  [switch]$Prueba,
  [switch]$PruebaVentana,
  [string]$Textos = '',
  [string]$PruebaMensajes = ''
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$T = @{
  configurarMotores = 'configurarMotores'
  estado = 'estado'; comprobar = 'comprobar'; motor = 'motor'
  automatico = 'auto'; agy = 'agy'; t3 = 't3'; claude = 'claude'; codex = 'codex'
  motorAuto = ''; motorAgy = ''; motorT3 = ''; motorClaude = ''; motorCodex = ''
  registro = 'registro'; carpeta = 'carpeta'; inicio = 'inicio'; salir = 'salir'
  guias = 'guias'; enlace = 'enlace'; enlaces = 'enlaces'
  actualizar = 'actualizar'; actualizacion = 'actualizacion'; avisos = 'avisos (%n)'; avisosArchivo = 'avisosArchivo'
  avisosCopiar = 'avisosCopiar'; avisosIssue = 'avisosIssue'; version = 'version %v'
}

function TextoMotorMenu([string]$v) {
  switch ($v) {
    'auto' { if ($T.motorAuto) { return $T.motorAuto } else { return $T.automatico } }
    'agy' { if ($T.motorAgy) { return $T.motorAgy } else { return $T.agy } }
    't3' { if ($T.motorT3) { return $T.motorT3 } else { return $T.t3 } }
    'claude' { if ($T.motorClaude) { return $T.motorClaude } else { return $T.claude } }
    'codex' { if ($T.motorCodex) { return $T.motorCodex } else { return $T.codex } }
    default { return $v }
  }
}
if ($Textos -ne '') {
  try {
    $leidos = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($Textos)) | ConvertFrom-Json
    foreach ($p in $leidos.PSObject.Properties) { $T[$p.Name] = [string]$p.Value }
  } catch {
    # se queda con los nombres de las claves
  }
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
$salida = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$salida.AutoFlush = $true
$salida.NewLine = "`n"

function Enviar([hashtable]$mensaje) {
  try {
    $salida.WriteLine((ConvertTo-Json -InputObject $mensaje -Compress -Depth 6))
  } catch {
    # la app ya no escucha
  }
}

function NuevoItem([string]$texto, [bool]$activo) {
  $item = New-Object System.Windows.Forms.ToolStripMenuItem
  $item.Text = $texto
  $item.Enabled = $activo
  return $item
}

# Cargar ventana de configuracion en el mismo hilo STA de WinForms.
. "$PSScriptRoot\ventana.ps1"

function AbrirVentanaDesdeBandeja {
  Mostrar-VentanaConfig
  Enviar @{ t = 'menu'; accion = 'abrir_ventana' }
}

# ---------- el menu ----------

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemConfigurar = NuevoItem $T.configurarMotores $true
$itemConfigurar.Font = New-Object System.Drawing.Font($itemConfigurar.Font, [System.Drawing.FontStyle]::Bold)
$itemConfigurar.Add_Click({ AbrirVentanaDesdeBandeja })
[void]$menu.Items.Add($itemConfigurar)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

$itemEstado = NuevoItem $T.estado $false
[void]$menu.Items.Add($itemEstado)
$itemsLinea = @()
for ($i = 0; $i -lt 3; $i++) {
  $linea = NuevoItem '' $false
  $linea.Visible = $false
  [void]$menu.Items.Add($linea)
  $itemsLinea += $linea
}
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

$itemComprobar = NuevoItem $T.comprobar $true
$itemComprobar.Add_Click({ Enviar @{ t = 'menu'; accion = 'comprobar' } })
[void]$menu.Items.Add($itemComprobar)

$itemMotor = NuevoItem $T.motor $true
$marcas = @{}
foreach ($v in @('auto', 'agy', 't3', 'claude', 'codex')) {
  $opcion = NuevoItem (TextoMotorMenu $v) $true
  $opcion.Tag = $v
  $opcion.Add_Click({ Enviar @{ t = 'menu'; accion = 'motor'; valor = [string]$args[0].Tag } })
  [void]$itemMotor.DropDownItems.Add($opcion)
  $marcas[$v] = $opcion
}
[void]$menu.Items.Add($itemMotor)

$itemRegistro = NuevoItem $T.registro $true
$itemRegistro.Add_Click({ Enviar @{ t = 'menu'; accion = 'registro' } })
[void]$menu.Items.Add($itemRegistro)
$itemCarpeta = NuevoItem $T.carpeta $true
$itemCarpeta.Add_Click({ Enviar @{ t = 'menu'; accion = 'carpeta' } })
[void]$menu.Items.Add($itemCarpeta)
# Biblioteca de guias: la carpeta, el enlace del portapapeles (lo lee la app) y volver a bajar los enlaces.
$itemGuias = NuevoItem $T.guias $true
$itemGuias.Add_Click({ Enviar @{ t = 'menu'; accion = 'guias' } })
[void]$menu.Items.Add($itemGuias)
$itemEnlace = NuevoItem $T.enlace $true
$itemEnlace.Add_Click({ Enviar @{ t = 'menu'; accion = 'enlace' } })
[void]$menu.Items.Add($itemEnlace)
$itemEnlaces = NuevoItem $T.enlaces $true
$itemEnlaces.Add_Click({ Enviar @{ t = 'menu'; accion = 'enlaces' } })
[void]$menu.Items.Add($itemEnlaces)
# Comercio (Task 8): la app pone la marca (mensaje inicio) y decide si lo crea o lo quita al pulsarlo.
$itemInicio = NuevoItem $T.inicio $true
$itemInicio.Add_Click({ Enviar @{ t = 'menu'; accion = 'inicio' } })
[void]$menu.Items.Add($itemInicio)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

# Actualizaciones, avisos de fallo y version.
$itemActualizar = NuevoItem $T.actualizar $true
$itemActualizar.Add_Click({ Enviar @{ t = 'menu'; accion = 'actualizar' } })
[void]$menu.Items.Add($itemActualizar)
$itemActualizacion = NuevoItem $T.actualizacion $false
[void]$menu.Items.Add($itemActualizacion)
$itemAvisos = NuevoItem ($T.avisos.Replace('%n', '0')) $false
$itemsAvisosSub = @{}
foreach ($a in @(@('avisos_archivo', 'avisosArchivo'), @('avisos_copiar', 'avisosCopiar'), @('avisos', 'avisosIssue'))) {
  $opcion = NuevoItem $T[$a[1]] $true
  $opcion.Tag = $a[0]
  $opcion.Add_Click({ Enviar @{ t = 'menu'; accion = [string]$args[0].Tag } })
  [void]$itemAvisos.DropDownItems.Add($opcion)
  $itemsAvisosSub[$a[1]] = $opcion
}
[void]$menu.Items.Add($itemAvisos)
$itemVersion = NuevoItem ($T.version.Replace('%v', '')) $false
[void]$menu.Items.Add($itemVersion)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$itemSalir = NuevoItem $T.salir $true
$itemSalir.Add_Click({ Enviar @{ t = 'menu'; accion = 'salir' } })
[void]$menu.Items.Add($itemSalir)

$script:ultimosAvisos = 0
$script:ultimaVersion = ''

function AplicarTextosMenu($nuevoMenu) {
  if ($null -eq $nuevoMenu) { return }
  foreach ($p in $nuevoMenu.PSObject.Properties) { $T[$p.Name] = [string]$p.Value }
  $itemConfigurar.Text = $T.configurarMotores
  $itemComprobar.Text = $T.comprobar
  $itemMotor.Text = $T.motor
  foreach ($v in @('auto', 'agy', 't3', 'claude', 'codex')) {
    $marcas[$v].Text = TextoMotorMenu $v
  }
  $itemRegistro.Text = $T.registro
  $itemCarpeta.Text = $T.carpeta
  $itemGuias.Text = $T.guias
  $itemEnlace.Text = $T.enlace
  $itemEnlaces.Text = $T.enlaces
  $itemInicio.Text = $T.inicio
  $itemActualizar.Text = $T.actualizar
  $itemAvisos.Text = $T.avisos.Replace('%n', [string]$script:ultimosAvisos)
  foreach ($k in @($itemsAvisosSub.Keys)) { $itemsAvisosSub[$k].Text = $T[$k] }
  $itemVersion.Text = $T.version.Replace('%v', $script:ultimaVersion)
  $itemSalir.Text = $T.salir
}

# Los iconos propios (app\recursos, los dibuja tools\iconos\crear-iconos.ps1), al tamano de la bandeja. Si falta
# alguno o no se puede leer, el de Windows de siempre (Application, Warning o Error).
function CargarIcono([string]$nombre, $deWindows) {
  try {
    $ruta = Join-Path $PSScriptRoot (Join-Path '..\recursos' $nombre)
    if (Test-Path -LiteralPath $ruta) { return New-Object System.Drawing.Icon($ruta, [System.Windows.Forms.SystemInformation]::SmallIconSize) }
  } catch { }
  return $deWindows
}
$iconos = @{
  ok = CargarIcono 'snetforever.ico' ([System.Drawing.SystemIcons]::Application)
  aviso = CargarIcono 'snetforever-aviso.ico' ([System.Drawing.SystemIcons]::Warning)
  error = CargarIcono 'snetforever-error.ico' ([System.Drawing.SystemIcons]::Error)
}

$icono = New-Object System.Windows.Forms.NotifyIcon
$icono.Icon = $iconos.ok
$icono.ContextMenuStrip = $menu
$icono.Text = 'SnetForever'
$icono.Add_MouseClick({
  param($sender, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
    AbrirVentanaDesdeBandeja
  }
})
$icono.Add_DoubleClick({ AbrirVentanaDesdeBandeja })
$icono.Visible = (-not $Prueba)

# Las entradas del menu (tambien las de los submenus), sin los separadores.
function ContarEntradas($items) {
  $n = 0
  foreach ($i in $items) {
    if ($i -is [System.Windows.Forms.ToolStripMenuItem]) {
      $n += 1
      $n += ContarEntradas $i.DropDownItems
    }
  }
  return $n
}

# ---------- mensajes de la app ----------

$contexto = New-Object System.Windows.Forms.ApplicationContext

function Terminar {
  $reloj.Stop()
  Cerrar-VentanaConfig
  $icono.Visible = $false
  $icono.Dispose()
  [System.Windows.Forms.Application]::Exit()
}

$script:tuvoUi = $false

function Aplicar([string]$texto) {
  if ([string]::IsNullOrWhiteSpace($texto)) { return }
  try { $m = $texto | ConvertFrom-Json } catch { return }
  switch ($m.t) {
    'estado' {
      if ($m.texto -ne $null) { $itemEstado.Text = [string]$m.texto }
      $lineas = @($m.lineas)
      for ($i = 0; $i -lt 3; $i++) {
        if ($m.lineas -ne $null -and $i -lt $lineas.Count -and [string]$lineas[$i] -ne '') {
          $itemsLinea[$i].Text = [string]$lineas[$i]
          $itemsLinea[$i].Visible = $true
        } else {
          $itemsLinea[$i].Visible = $false
        }
      }
      $tip = if ($m.tooltip) { [string]$m.tooltip } else { [string]$m.texto }
      if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
      if ($tip -ne '') { $icono.Text = $tip }
      if ($m.icono -eq 'error') { $icono.Icon = $iconos.error }
      elseif ($m.icono -eq 'aviso') { $icono.Icon = $iconos.aviso }
      else { $icono.Icon = $iconos.ok }
    }
    'motor' {
      foreach ($k in @($marcas.Keys)) { $marcas[$k].Checked = ($k -eq [string]$m.valor) }
    }
    'globo' {
      $titulo = [string]$m.titulo
      $cuerpo = [string]$m.texto
      if ($titulo.Length -gt 63) { $titulo = $titulo.Substring(0, 63) }
      if ($cuerpo.Length -gt 255) { $cuerpo = $cuerpo.Substring(0, 255) }
      $icono.ShowBalloonTip(5000, $titulo, $cuerpo, [System.Windows.Forms.ToolTipIcon]::Info)
    }
    'entradas' {
      if ($m.actualizacion -ne $null) { $itemActualizacion.Text = [string]$m.actualizacion }
      $n = 0
      try { $n = [int]$m.avisos } catch { $n = 0 }
      if ($n -lt 0) { $n = 0 }
      $script:ultimosAvisos = $n
      $itemAvisos.Text = $T.avisos.Replace('%n', [string]$n)
      $itemAvisos.Enabled = ($n -gt 0)
      if ($m.version -ne $null) {
        $script:ultimaVersion = [string]$m.version
        $itemVersion.Text = $T.version.Replace('%v', $script:ultimaVersion)
      }
    }
    'inicio' {
      $itemInicio.Checked = ($m.valor -eq $true)
    }
    'textos' {
      AplicarTextosMenu $m.menu
    }
    'ui' {
      $script:tuvoUi = $true
      Aplicar-EstadoVentana $m.datos
    }
    'prueba_ui' {
      if ($Prueba) { Aplicar-AccionPruebaVentana $m }
    }
    'abrir_ventana' {
      if (-not $Prueba) { Mostrar-VentanaConfig }
    }
    'salir' { Terminar }
  }
}

if ($Prueba) {
  if ($PruebaMensajes -ne '') {
    $lineasPrueba = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($PruebaMensajes)) -split "`n"
    foreach ($l in $lineasPrueba) { Aplicar $l }
  }
  Enviar @{ t = 'listo' }
  Enviar @{ t = 'entradas_listas'; n = [int](ContarEntradas $menu.Items); configurar = [string]$itemConfigurar.Text; comprobar = [string]$itemComprobar.Text }
  if ($PruebaVentana -or $script:tuvoUi) {
    Enviar (Resumen-VentanaPrueba)
  }
  Cerrar-VentanaConfig
  $icono.Dispose()
  $menu.Dispose()
  exit 0
}

# El proceso padre: se abre su handle ahora, para que un PID reutilizado despues no se confunda con el.
$padre = $null
$padreAusente = $false
if ($PadrePid -gt 0) {
  try {
    $padre = Get-Process -Id $PadrePid
    $null = $padre.Handle
  } catch {
    $padre = $null
    $padreAusente = $true
  }
}

$entrada = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$script:lectura = $entrada.ReadLineAsync()

function Latido {
  if ($padreAusente -or ($padre -ne $null -and $padre.HasExited)) { Terminar; return }
  while ($script:lectura -ne $null -and $script:lectura.IsCompleted) {
    $tarea = $script:lectura
    $script:lectura = $null
    $texto = $null
    try { $texto = $tarea.Result } catch { Terminar; return }
    if ($texto -eq $null) { Terminar; return }
    Aplicar $texto
    $script:lectura = $entrada.ReadLineAsync()
  }
}

$reloj = New-Object System.Windows.Forms.Timer
$reloj.Interval = 200
$reloj.Add_Tick({
  try { Latido } catch { [Console]::Error.WriteLine($_.Exception.Message) }
})
$reloj.Start()

Enviar @{ t = 'listo' }
try {
  [void][System.Windows.Forms.Application]::Run($contexto)
} finally {
  Cerrar-VentanaConfig
  $icono.Visible = $false
  $icono.Dispose()
}
exit 0
