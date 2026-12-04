# Remove o "Ver tela" deste computador (protocolo painelvnc:// e a senha guardada).
Remove-Item 'HKCU:\Software\Classes\painelvnc' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $env:APPDATA 'PainelVNC') -Recurse -Force -ErrorAction SilentlyContinue
Write-Host 'Ver tela removido deste computador.'
