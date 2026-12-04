# Abre a tela de um operador no TightVNC a partir do link do Painel de Telefonia:
#   painelvnc://<ip>/?viewer=<caminho do tvnviewer.exe>&s=<senha do VNC em base64>
# viewer e s sao definidos pelo Administrador no painel (Configuracoes > Limites e metas > Ver tela).
# Chamado pelo Windows (protocolo registrado por instalar.ps1). Sem viewer/s no link, usa o que foi configurado neste
# computador por configurar.cmd (senha guardada pelo Windows com DPAPI).
param([string]$Url)
$ErrorActionPreference = 'Stop'

function Falha([string]$msg) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($msg, 'Ver tela - Painel de Telefonia', 'OK', 'Error')
    exit 1
}

# configuracao local (opcional)
$arq = Join-Path (Join-Path $env:APPDATA 'PainelVNC') 'config.json'
$cfg = $null
if (Test-Path $arq) { try { $cfg = Get-Content $arq -Raw | ConvertFrom-Json } catch { $cfg = $null } }

# so aceita painelvnc://<IPv4 da rede interna>/ com os parametros viewer e s
if ($Url -notmatch '^painelvnc://(\d{1,3}(?:\.\d{1,3}){3})/?(?:\?([A-Za-z0-9%._~=&+/-]*))?$') { Falha "Link inválido: $Url" }
$ip = $Matches[1]
$qs = if ($Matches[2]) { $Matches[2] } else { '' }
$par = @{}
foreach ($p in $qs.Split('&')) {
    if ($p -match '^(viewer|s)=(.*)$') { $par[$Matches[1]] = [Uri]::UnescapeDataString($Matches[2]) }
}
$o = @($ip.Split('.') | ForEach-Object { [int]$_ })
if (@($o | Where-Object { $_ -gt 255 }).Count) { Falha "Endereço inválido: $ip" }
$interna = ($o[0] -eq 10) -or ($o[0] -eq 192 -and $o[1] -eq 168) -or ($o[0] -eq 172 -and $o[1] -ge 16 -and $o[1] -le 31)
if (-not $interna) { Falha "Só abre telas da rede interna (pedido para $ip)." }

# tvnviewer: so um arquivo tvnviewer.exe num disco local (nunca outro programa, nem caminho de rede)
function Viewer-Valido([string]$c) {
    return $c -and $c -match '^[A-Za-z]:\\' -and $c -notmatch '\.\.' -and ((Split-Path -Leaf $c) -ieq 'tvnviewer.exe') -and (Test-Path -LiteralPath $c -PathType Leaf)
}
$candidatos = @()
if ($par['viewer']) { $candidatos += $par['viewer'] }
if ($cfg -and $cfg.viewer) { $candidatos += [string]$cfg.viewer }
$candidatos += @("$env:ProgramFiles\TightVNC\tvnviewer.exe", "${env:ProgramFiles(x86)}\TightVNC\tvnviewer.exe", "$env:LOCALAPPDATA\Programs\TightVNC\tvnviewer.exe")
$viewer = $candidatos | Where-Object { Viewer-Valido $_ } | Select-Object -First 1
if (-not $viewer) {
    Falha ("Não achei o TightVNC Viewer (tvnviewer.exe) neste computador. Procurei em:`n`n" + (($candidatos | Select-Object -Unique) -join "`n") +
           "`n`nInstale o TightVNC Viewer ou ajuste o caminho em Configuracoes > Limites e metas > Ver tela.")
}

# senha: a do painel (Administrador); sem ela, a guardada neste computador
$senha = ''
if ($par['s']) {
    try { $senha = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($par['s'])) } catch { Falha 'A senha enviada pelo painel veio inválida.' }
} elseif ($cfg -and $cfg.senha) {
    try { $sec = ConvertTo-SecureString $cfg.senha } catch { Falha 'Não consegui ler a senha guardada neste computador (foi configurada por outro usuário do Windows?). Rode configurar.cmd.' }
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { $senha = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$porta = 5900
if ($cfg -and $cfg.porta -and [int]$cfg.porta -ge 1 -and [int]$cfg.porta -le 65535) { $porta = [int]$cfg.porta }

# igual ao teste manual: tvnviewer.exe -host=<ip> -password=<senha> (a porta so entra se nao for a padrao 5900)
$args_ = @("-host=$ip")
if ($porta -ne 5900) { $args_ += "-port=$porta" }
if ($senha) { $args_ += $(if ($senha -match '\s') { '"-password=' + $senha.Replace('"', '') + '"' } else { "-password=$senha" }) }
Start-Process -FilePath $viewer -ArgumentList $args_
