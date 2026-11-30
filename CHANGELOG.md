# Histórico de versões

## 1.0.0 — 2026-11-30

Primeira versão pública, extraída do painel em uso num FreePBX 17 / Asterisk 22.

- Coletor (Python 3, cron a cada minuto): saídas pelo log `full`, filas pelo `queue_log`, entrantes pelo CDR.
- Abas Ao vivo, Filas, Entrantes e Saídas; detalhe de cada número com lista das chamadas; exportação CSV.
- Usuários com perfil (administrador/usuário), restrição por fila e por aba, troca da própria senha.
- Instalador idempotente e desinstalador.
