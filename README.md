# Domus

> O seu lar, organizado.

Gestor financeiro e doméstico para famílias. Reúne contas, cartões e faturas, lançamentos (inclusive parcelados e recorrentes), orçamentos, metas, estoque da casa e lista de compras. Tem também o **Cato**, um assistente de IA disponível no app e no Telegram.

## Stack

- **Front-end:** Vue 3, Vite, Tailwind
- **Back-end:** Supabase (Postgres, Auth, Edge Functions em Deno)

## Rodando localmente

```zsh
npm install
supabase start
npm run db:reset-seed
npm run dev
```

O passo a passo completo está em [INSTALL.md](INSTALL.md).

## Documentação

O site de documentação (Docusaurus) fica em [`website/`](website/) e é publicado no GitHub Pages a cada push na `main`. Para ver localmente: `cd website && npm install && npm start`.

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Toda contribuição exige aceitar o [CLA](CLA.md).

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md). O uso não comercial é livre, e o uso comercial é exclusivo do autor.
