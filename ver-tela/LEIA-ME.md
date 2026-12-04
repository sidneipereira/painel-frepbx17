# Ver tela (TightVNC) pelo Painel de Telefonia

O botão **🖥 Ver tela** aparece no painel ao lado de **🎧 Escutar**, para quem tem permissão de escuta:
- nos cartões de **Ao vivo › Ramais**, para todo ramal registrado;
- na tabela de atendentes da aba **Filas**, para quem está online.

## Como funciona

1. No clique, o painel pergunta ao PBX em que IP o ramal está registrado. O telefone do operador (MicroSIP
   ou um softphone no navegador) roda no próprio computador, então o IP do ramal é o IP do computador dele.
2. O acesso fica registrado na auditoria **Configurações › Escutas de ligações**: "tela aberta (IP)".
3. O navegador abre o link `painelvnc://<ip>/?viewer=<caminho>&s=<senha>`, que este pacote registra no Windows e
   que chama o `tvnviewer.exe -host=<ip> -port=5900 -password=<senha>`.

**Senha do VNC:** uma só para todos os acessos, definida pelo **Administrador** em Configurações › Limites e metas ›
Ver tela. Ela não aparece em nenhuma tela; vai no link só no momento do clique, para quem tem permissão de escuta,
e o acesso fica na auditoria. O Supervisor usa sem ver. Limite honesto: quem tem a permissão e conhece as ferramentas
do navegador consegue ver a senha no link, e ela aparece na linha de comando do tvnviewer (é como o TightVNC recebe
a senha). Sem senha no painel, vale a guardada no computador por configurar.cmd (criptografada pelo Windows).

O abridor só aceita IPs da rede interna (10.x, 172.16–31.x, 192.168.x) e só roda um arquivo **tvnviewer.exe**.

## Instalar (uma vez em cada computador de supervisor)

1. Tenha o **TightVNC Viewer** instalado. O abridor procura o `tvnviewer.exe` nesta ordem: caminho do painel,
   caminho do configurar.cmd, `C:\Program Files\TightVNC`, `C:\Program Files (x86)\TightVNC`.
2. Baixe o pacote pelo painel (link **baixar o ver-tela** no aviso do botão ou em Configurações › Limites e metas), descompacte e
   dê dois cliques em **instalar.cmd**. Não pergunta nada.
3. No painel, clique em **Ver tela**. Na primeira vez o navegador pergunta se pode abrir o link:
   marque **Sempre permitir** e confirme.

Se nada acontecer em 3 s, o painel mostra um aviso com o link do instalador (sinal de que este computador ainda não
tem o ver-tela).

Não precisa de administrador: o registro é só para o usuário atual do Windows.
## Trocar o caminho do tvnviewer, a porta ou a senha

**Caminho do tvnviewer pelo painel** (Administrador e Supervisor): Configurações › Limites e metas › **Ver tela (TightVNC)**.

- **Só para mim**: o caminho que vale para você, em qualquer computador.
- **Padrão para todos** (só Administrador): vale para quem não definiu o próprio.
- Em branco nos dois: vale o caminho configurado no computador (configurar.cmd).

O painel só aceita um arquivo chamado **tvnviewer.exe** num disco local (`C:\...`), nunca outro programa nem
caminho de rede. O abridor deste computador confere de novo: se o caminho não for um tvnviewer.exe que existe
aqui, usa o do configurar.cmd. A **senha** do VNC nunca vai pelo painel: fica só neste computador.

**configurar.cmd** (porta, senha e caminho local): mostra o valor atual de cada item; **Enter mantém**.
No caminho dá para digitar o caminho completo, apertar **P** para escolher o arquivo numa janela ou **-** para
não ter caminho local (vale o do painel).

Para remover tudo, use `desinstalar.cmd`.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `instalar.cmd` / `instalar.ps1` | roda o configurar e registra `painelvnc://` em HKCU |
| `configurar.cmd` / `configurar.ps1` | caminho do tvnviewer, porta e senha (Enter mantém o atual) |
| `abrir-tela.ps1` | chamado pelo Windows ao clicar no link; valida o IP e abre o tvnviewer |
| `desinstalar.cmd` / `desinstalar.ps1` | remove o registro e a senha guardada |

Configuração gravada em `%APPDATA%\PainelVNC\config.json` (caminho do viewer, porta, senha criptografada).

## Problemas comuns

- **"O ramal não está registrado"**: o telefone do operador (MicroSIP ou o softphone no navegador) está fechado, então não há IP para abrir.
- **O tvnviewer abre mas não conecta**: confira se o TightVNC Server está rodando no computador do operador
  e se o firewall dele libera a porta (5900).
- **Ramal registrado pelo IP do roteador** (ex.: 192.168.0.1): o operador está atrás de NAT e a tela
  não é alcançável por esse IP.
