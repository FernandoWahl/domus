---
title: Dados de teste (seed)
---

# Dados de teste (seed)

O seed cria um espaço de teste com dados fictícios em todas as telas, para desenvolver e testar localmente sem depender de nada da produção.

## Usuários de teste

| E-mail | Senha | Papel |
|---|---|---|
| `teste@domus.dev` | `Teste@123` | Proprietário do espaço **Casa de Teste** |
| `membro@domus.dev` | `Teste@123` | Visualizador do mesmo espaço, para testar os [papéis](./13-papeis-e-permissoes.md) |

Os dois já vêm com o e-mail confirmado, então é só entrar.

:::warning
Só para o ambiente local. Nunca rode o seed em produção: ele cria usuários com senha conhecida e dados falsos.
:::

## Como rodar

Com o Supabase local de pé (`supabase start`), zere o banco e popule de novo:

```bash
npm run db:reset-seed
```

Ele faz duas coisas em sequência:

1. `supabase db reset`: apaga o banco local, aplica todas as migrations e o `supabase/seed.sql`, que traz só o que é global (categorias e bancos padrão).
2. `npm run db:seed`: cria os usuários e o espaço de teste por cima disso.

No fim, o seed mostra o login e um resumo do que foi criado.

:::note[O seed não roda duas vezes]
Rodar `npm run db:seed` de novo sem resetar falha de propósito, com a mensagem de que o usuário de teste já existe, para não duplicar contas e lançamentos. Para recomeçar, use sempre `npm run db:reset-seed`.
:::

## O que é criado

- **Dinheiro:** contas com dados bancários e chaves Pix, cartão de crédito e cartão benefício (VR), cerca de 4 meses de lançamentos, faturas pagas, adiantadas e parceladas, compra parcelada, conta fixa mensal (aluguel), transferência, orçamentos (inclusive ligados ao cartão), assinaturas, objetivos com depósitos, regras de categorização e uma categoria personalizada.
- **A pagar e a receber:** IPTU parcelado com 2 parcelas pagas, financiamento imobiliário SAC, consulta com pedido de reembolso parcialmente pago e um empréstimo a receber.
- **Casa:** agenda extra com eventos (com custo, repetidos e passados), receitas com histórico de preparo, listas de compras (em andamento com ingredientes de receita, concluída com entrada no estoque, e modelo) e estoque com lotes, validades, movimentos, histórico de preço e tags.
- **Cato e avisos:** memórias, uma conversa de exemplo, insights do painel, notificações, relatório de gastos fixos (mês atual e prévia), códigos de streaming e avisos de banco do app Android esperando conferência.

**Fica de fora** o que depende de conta ou chave externa: IA, Telegram, Google Agenda, push, MCP e anexos no Storage.

## Onde fica o código

| Arquivo | O que cria |
|---|---|
| `scripts/seed-dev.mjs` | Usuários, espaço e o núcleo financeiro: contas, cartão, tags, orçamentos, assinaturas, lançamentos, faturas, objetivos e o cadastro básico do estoque. |
| `scripts/seed-dev-features.mjs` | O restante, pelo mesmo caminho do app (as funções do banco que as telas chamam), para os dados ficarem iguais aos criados pela interface. |
| `scripts/seed-fixed-expenses-report.ts` | Gera o relatório de gastos fixos pelo Deno quando a edge function local não está disponível. |

Ao criar uma funcionalidade nova, inclua dados dela no `seed-dev-features.mjs` para a tela não aparecer vazia no ambiente local.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "Usuário de teste (teste@domus.dev) já existe" | O banco já tem o seed. Rode `npm run db:reset-seed`. |
| Login não funciona | O banco foi resetado sem o seed. Rode `npm run db:seed`. |
| Aviso "relatório de gastos fixos não gerado" | A edge function local falhou. O resto do seed foi criado; clique em **Gerar** na tela de Gastos fixos. |
| Erro de conexão no seed | O Supabase local não está de pé. Rode `supabase start` e confira com `supabase status`. |
