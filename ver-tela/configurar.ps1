# Configura o "Ver tela" deste computador: caminho do TightVNC Viewer, porta e senha do VNC.
# Mostra o valor atual de cada item; Enter mantem. Rode de novo quando quiser trocar algo.
# A configuracao fica em %APPDATA%\PainelVNC\config.json (senha criptografada pelo Windows, DPAPI).
param([switch]$SoCriar)
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA 'PainelVNC'
$arq = Join-Path $dir 'config.json'
New-Item -ItemType Directory -Force $dir | Out-Null

$cfg = $null
if (Test-Path $arq) { $cfg = Get-Content $arq -Raw | ConvertFrom-Json }

function Procura-Viewer {
    $c = @(
        (Join-Path $env:ProgramFiles 'TightVNC\tvnviewer.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'TightVNC\tvnviewer.exe'),
        (Join-Path $aqui 'tvnviewer.exe')
    ) | Where-Object { $_ -and (Test-Path $_) }
    return @($c)[0]
}

function Escolhe-Arquivo([string]$inicial) {
    Add-Type -AssemblyName System.Windows.Forms
    $d = New-Object System.Windows.Forms.OpenFileDialog
    $d.Title = 'Onde está o tvnviewer.exe?'
    $d.Filter = 'TightVNC Viewer (tvnviewer.exe)|tvnviewer.exe|Programas (*.exe)|*.exe'
    if ($inicial -and (Test-Path (Split-Path -Parent $inicial))) { $d.InitialDirectory = Split-Path -Parent $inicial }
    if ($d.ShowDialog() -eq 'OK') { return $d.FileName }
    return $null
}

Write-Host ''
Write-Host '=== Ver tela - configuração ===' -ForegroundColor Cyan
Write-Host "Arquivo: $arq"
Write-Host ''

# 1. caminho do tvnviewer.exe
$atual = if ($cfg -and $cfg.viewer) { $cfg.viewer } else { Procura-Viewer }
while ($true) {
    $mostra = if ($atual) { $atual + $(if (Test-Path $atual) { '' } else { '  (NÃO ENCONTRADO)' }) } else { '(não definido)' }
    Write-Host "Caminho do tvnviewer.exe: $mostra"
    $r = (Read-Host '  Enter = manter · P = procurar o arquivo · - = nenhum (usar o do painel) · ou digite o caminho').Trim().Trim('"')
    if ($r -eq '-') { $viewer = ''; Write-Host '  Sem caminho neste computador: vale o definido no painel (Configuracoes > Limites e metas > Ver tela).'; break }
    if ($r -eq '' -and -not $atual) { $viewer = ''; Write-Host '  Sem caminho neste computador: vale o definido no painel (Configuracoes > Limites e metas > Ver tela).'; break }
    if ($r -eq '') { $novo = $atual }
    elseif ($r -match '^[pP]$') { $novo = Escolhe-Arquivo $atual; if (-not $novo) { continue } }
    else { $novo = $r }
    if ($novo -and (Test-Path $novo -PathType Leaf) -and $novo -match '\.exe$') { $viewer = $novo; break }
    Write-Host "  Arquivo não encontrado ou não é .exe: $novo" -ForegroundColor Yellow
    $atual = $null
}

# 2. porta
$pAtual = if ($cfg -and $cfg.porta) { [string]$cfg.porta } else { '5900' }
while ($true) {
    $r = (Read-Host "Porta do VNC nos computadores dos operadores [$pAtual]").Trim()
    if ($r -eq '') { $r = $pAtual }
    if ($r -match '^\d{1,5}$' -and [int]$r -ge 1 -and [int]$r -le 65535) { $porta = [int]$r; break }
    Write-Host '  Porta inválida.' -ForegroundColor Yellow
}

# 3. senha (Enter mantem a guardada)
$senha = if ($cfg -and $cfg.senha) { $cfg.senha } else { $null }
$pergunta = if ($senha) { 'Senha do VNC (Enter = manter a guardada; não aparece ao digitar)' } else { 'Senha do VNC dos operadores (não aparece ao digitar)' }
$sec = Read-Host $pergunta -AsSecureString
if ($sec.Length -gt 0) { $senha = ConvertFrom-SecureString $sec }
elseif (-not $senha) { Write-Host '  Sem senha: o TightVNC vai pedir a senha a cada conexão.' -ForegroundColor Yellow; $senha = '' }

@{ viewer = $viewer; porta = $porta; senha = $senha } | ConvertTo-Json | Set-Content $arq -Encoding UTF8
Write-Host ''
Write-Host ("Salvo. TightVNC Viewer: " + $(if ($viewer) { $viewer } else { '(o do painel)' }) + " · porta $porta") -ForegroundColor Green
