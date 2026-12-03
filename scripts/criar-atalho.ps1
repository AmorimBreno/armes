# Cria o atalho "Armes" na Área de Trabalho e no Menu Iniciar, apontando para Armes.vbs (sem terminal).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vbs  = Join-Path $root 'Armes.vbs'
$icon = Join-Path $root 'assets\armes.ico'
if (-not (Test-Path $vbs)) { throw "Não encontrei $vbs" }

$shell = New-Object -ComObject WScript.Shell
$destinos = @(
  @{ Nome = 'Área de Trabalho'; Pasta = [Environment]::GetFolderPath('Desktop') },
  @{ Nome = 'Menu Iniciar';     Pasta = [Environment]::GetFolderPath('Programs') }
)
foreach ($d in $destinos) {
  if (-not $d.Pasta -or -not (Test-Path $d.Pasta)) { Write-Host "Pulei o $($d.Nome): pasta não encontrada."; continue }
  $lnk = Join-Path $d.Pasta 'Armes.lnk'
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath       = Join-Path $env:SystemRoot 'System32\wscript.exe'
  $s.Arguments        = '"' + $vbs + '"'
  $s.WorkingDirectory = $root
  $s.IconLocation     = $icon
  $s.Description      = 'Armes - harness multimodelo'
  $s.Save()
  Write-Host "Atalho criado: $lnk"
}
Write-Host ''
Write-Host 'Pronto! Abra o Armes pelo ícone na Área de Trabalho ou pelo Menu Iniciar.'
