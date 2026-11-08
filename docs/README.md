# Documentação — Domus

Índice da documentação do projeto. Cada arquivo cobre uma área; leia na ordem abaixo se for a primeira vez no projeto.

| Doc | Conteúdo |
|---|---|
| [01-visao-geral.md](./01-visao-geral.md) | O que é o Domus, a persona Cato, roadmap macro |
| [02-stack.md](./02-stack.md) | Stack técnica (front, back, IA) e convenções de código |
| [03-ambiente-local.md](./03-ambiente-local.md) | Como rodar o projeto localmente (Supabase + front) |
| [04-database.md](./04-database.md) | Schema do banco, tabelas, funções, RLS |
| [05-cato-ia.md](./05-cato-ia.md) | Arquitetura de IA/RAG da persona Cato |
| [06-status-e-pendencias.md](./06-status-e-pendencias.md) | O que já funciona, o que falta, dívidas técnicas conhecidas |
| [08-ideias-ia.md](./08-ideias-ia.md) | Backlog único de IA (telas, Cato, automações) com prioridade e histórico do que foi feito. ⭐ **Próxima entrega: Conciliação assistida** |
| [09-notificacoes-android-fcm.md](./09-notificacoes-android-fcm.md) | Plano (não implementado) de notificações push nativas no Android via FCM |
| [10-melhorias-sugeridas.md](./10-melhorias-sugeridas.md) | Backlog de funcionalidades e melhorias técnicas sem IA, com prioridade |
| [11-mcp.md](./11-mcp.md) | Servidor MCP: ferramentas do Cato pra Claude Code/Desktop, n8n e outros, com token pessoal |
| [12-lista-de-compras.md](./12-lista-de-compras.md) | Lista de compras: várias listas, itens livres ou do estoque, modo mercado, sugestões, Telegram/Cato e entrada no estoque |
| [13-papeis-e-permissoes.md](./13-papeis-e-permissoes.md) | Papéis do espaço (proprietário, admin, membro, visualizador): matriz, regra pra recursos novos e onde cada regra é aplicada |
| [14-receitas.md](./14-receitas.md) | Receitas (Casa › Cozinha): plano por fases — banco, IA, tools Cato/MCP, cards, web e app |

## Contexto rápido

Domus é um gestor financeiro familiar (Vue 3 + TailAdmin + Supabase). Este projeto (`domus-recreate`) é uma reconstrução do código-fonte original: o front foi copiado do projeto antigo sem alterações de funcionalidade, e o schema do banco foi **reconstruído do zero em uma única migration** (`supabase/migrations/20260903012708_initial_schema.sql`), corrigindo bugs pontuais do schema antigo (detalhes em [06-status-e-pendencias.md](./06-status-e-pendencias.md)).
