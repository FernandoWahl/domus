---
title: Integrações (MCP)
sidebar_position: 10
---

# Integrações (MCP)

Em **Configurações › Integrações (MCP)** (`/settings/mcp`) você conecta o Claude, o n8n ou outro cliente MCP ao Domus. O cliente usa as mesmas ferramentas do Cato: consultar gastos, lançar, categorizar, estoque e agenda.

![Tela Integrações (MCP)](/img/config-mcp.png)

## Endereço do servidor

O mesmo endereço para todos os clientes, com botão **Copiar**. Quem define o espaço e a pessoa é o token ou o login pelo Claude.

## Claude no navegador, celular e Desktop (sem token)

1. No Claude: Configurações › Conectores › Adicionar conector personalizado.
2. Nome "Domus" e o endereço do servidor.
3. Clique em Conectar, entre no Domus, escolha o espaço e autorize.

Os apps conectados assim aparecem listados na tela, e dá para desconectá-los.

## Tokens de acesso

Para Claude Code, n8n e outros clientes que usam token:

1. Crie um token com um nome que lembre onde ele vai ser usado ("Claude Code — notebook").
2. Copie o comando pronto e cole no cliente. As abas trazem a configuração de cada um:
   - **Claude Code:** comando para rodar no terminal. Com `--scope user` vale em todos os projetos; depois, `/mcp` mostra o Domus conectado.
   - **Claude Desktop:** trecho para o `claude_desktop_config.json` (Configurações › Desenvolvedor › Editar configuração). Reinicie o app depois; precisa do Node instalado.
   - **n8n e outros:** no n8n, nó "MCP Client Tool" com transporte HTTP Streamable e autenticação por header. Serve para qualquer cliente MCP por HTTP.
3. Peça algo como "quanto gastei com mercado este mês?" ou "lança 42,90 de farmácia no Nubank".

- O token aparece **uma única vez**, logo depois de criado. Guarde num lugar seguro.
- Cada token vale só para você e para este espaço. Se você sair do espaço, os seus tokens param de funcionar.
- Use um token por cliente e revogue o que não usa mais. Ele para na hora.

:::warning
Pelo MCP, quem confirma as gravações é o cliente (o Claude mostra cada chamada antes de executar). O Domus grava na hora.
:::

Detalhes do protocolo e das ferramentas em [Servidor MCP](../../ia/mcp.md).
