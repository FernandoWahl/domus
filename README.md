# Domus

> O seu lar, organizado.

Gestor financeiro e doméstico para famílias. Reúne contas, cartões e faturas, lançamentos (inclusive parcelados e recorrentes), orçamentos, metas, estoque da casa e lista de compras. Tem também o **Cato**, um assistente de IA disponível no app e no Telegram.

## Por que o Domus existe

Nunca me adaptei aos apps de finanças que experimentei. Além disso, eu queria um lugar só para cuidar também da casa e dos compromissos da família, e não apenas do dinheiro. Também era importante que todos que moram na casa pudessem participar, cada um com o seu acesso. O Domus nasceu dessa necessidade.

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

A documentação completa está em **[fernandowahl.github.io/domus](https://fernandowahl.github.io/domus/)**. O código do site (Docusaurus) fica em [`website/`](website/) e é publicado no GitHub Pages a cada push na `main`. Para ver localmente: `cd website && npm install && npm start`.

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Toda contribuição exige aceitar o [CLA](CLA.md).

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md). O uso não comercial é livre, e o uso comercial é exclusivo do autor.
