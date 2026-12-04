# Segurança

O painel mostra números de clientes e nomes de atendentes. Trate-o como um sistema interno.

## O que já vem feito

- **Separação de privilégios no banco.** O coletor usa `painel_rw` (escreve no `painel`, só lê as tabelas
  do FreePBX que precisa). A web usa `painel_web`: só leitura, mais `INSERT/UPDATE` em `usuarios` e `INSERT`
  em `login_falha`.
- **Gravação no FreePBX só pela ponte.** A web não tem acesso de escrita ao banco do FreePBX: as alterações de filas e
  ramais (só administrador, `POST` com CSRF) passam por `/opt/painel-telefonia/freepbx.php`, fora da pasta pública,
  que valida ramal, nome e contexto (só os de `ramal_contextos`), grava e registra na tabela `alteracao`.
- **AMI restrito.** Usuário `painel` aceito só de `127.0.0.1`; a web só envia consultas. O privilégio `system`
  é exigido pelo Asterisk para `PJSIPShowEndpoint`; a senha fica em `painel.ini` (`root:asterisk`, 640).
- **Configuração fora da pasta pública.** `/etc/painel-telefonia/` e `/opt/painel-telefonia/web/lib.php`.
- **Senhas** com bcrypt; geradas com 14 caracteres aleatórios; comparação em tempo constante.
- **Força bruta:** 8 falhas por IP em 15 minutos bloqueiam o login; cada falha espera 0,8 s.
- **Sessão:** cookie `HttpOnly`, `Secure` quando em HTTPS, restrito a `/painel/`; ID trocado no login;
  expira após 12 h sem uso; a cada requisição confere se o usuário segue ativo e qual o seu perfil.
- **CSRF:** login com token no formulário; toda alteração exige `POST` com o cabeçalho `X-CSRF`.
- **Escopo no servidor:** o usuário restrito a algumas filas nunca recebe dados de outras; o filtro está
  nas consultas, não no navegador.
- **SQL** só com parâmetros (`PDO`, sem emulação de prepared statements).
- **Saída HTML** sempre escapada (`htmlspecialchars` no PHP, `esc()` no JS).

## O que fica com você

- **Não exponha o painel na internet.** Libere `/painel/` só na rede interna ou pela VPN (Firewall do
  FreePBX, zona *Trusted*/*Local*).
- **Use HTTPS** (o certificado do FreePBX serve): sem ele, senha e cookie trafegam em texto aberto.
- Troque a senha do `admin` no primeiro acesso e crie um usuário por pessoa.
- Faça backup do banco `painel` junto com o do FreePBX, se quiser guardar o histórico.
