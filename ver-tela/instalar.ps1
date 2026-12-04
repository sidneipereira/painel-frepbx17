# Instala o "Ver tela" do Painel de Telefonia neste computador (so para o usuario atual, sem administrador).
# Registra o link painelvnc:// para o painel abrir o TightVNC. O caminho do tvnviewer e a senha vem do painel
# (Administrador: Configuracoes > Limites e metas > Ver tela). Para usar outros so neste computador: configurar.cmd.
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA 'PainelVNC'
New-Item -ItemType Directory -Force $dir | Out-Null

Copy-Item (Join-Path $aqui 'abrir-tela.ps1') (Join-Path $dir 'abrir-tela.ps1') -Force
Copy-Item (Join-Path $aqui 'configurar.ps1') (Join-Path $dir 'configurar.ps1') -Force
$k = 'HKCU:\Software\Classes\painelvnc'
New-Item -Path "$k\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path $k -Name '(default)' -Value 'URL:Painel de Telefonia - Ver tela'
Set-ItemProperty -Path $k -Name 'URL Protocol' -Value ''
$cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $dir 'abrir-tela.ps1') + '" "%1"'
Set-ItemProperty -Path "$k\shell\open\command" -Name '(default)' -Value $cmd

$achou = @("$env:ProgramFiles\TightVNC\tvnviewer.exe", "${env:ProgramFiles(x86)}\TightVNC\tvnviewer.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
Write-Host ''
Write-Host 'Pronto. No painel, use o botão "Ver tela" ao lado de "Escutar".' -ForegroundColor Green
Write-Host 'Na primeira vez o navegador pergunta se pode abrir o link: marque "Sempre permitir" e confirme.'
if ($achou) { Write-Host "TightVNC Viewer encontrado: $achou" }
else { Write-Host 'Atenção: não achei o TightVNC Viewer no lugar padrão. Instale-o ou informe o caminho no painel (ou em configurar.cmd).' -ForegroundColor Yellow }
Write-Host 'Caminho e senha vêm do painel. Para usar outros só neste computador: configurar.cmd'
