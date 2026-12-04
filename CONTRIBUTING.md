# Contribuindo

Sugestões e correções são bem-vindas.

## Issues

Para um problema de classificação (chamada no motivo errado), mande o trecho do log `full` da chamada,
com o `[C-xxxxxxxx]`, **trocando os números de telefone** por outros fictícios. Informe as versões do
FreePBX e do Asterisk (`asterisk -rx "core show version"`).

Falha de segurança: não abra issue, veja [SECURITY.md](SECURITY.md).

## Código

- Sem dependências externas na interface (nada de CDN nem framework): o painel roda em redes fechadas.
- PHP 8.2 (o do FreePBX 17) e Python 3 da distribuição, com `MySQLdb`.
- Toda consulta SQL com parâmetros; todo texto vindo do banco escapado antes de virar HTML.
- Permissão e escopo de filas sempre conferidos no servidor (`api.php`), nunca só no navegador.
- Código, comentários e interface em português.
- Ao mudar `app.js` ou `app.css`, aumente `$v` em `web/public/index.php` (força o navegador a recarregar).
- Alteração no banco: só `CREATE TABLE IF NOT EXISTS` / `ALTER` que o `instalar.sh` possa rodar de novo.

Antes do pull request, rode o mesmo que a CI:

```bash
for f in cli/*.php web/*.php web/lib/*.php web/public/*.php; do php -l "$f"; done
python3 -m py_compile coletor/coletor.py
for f in web/public/*.js; do node --check "$f"; done
shellcheck -S warning instalar.sh desinstalar.sh
```
