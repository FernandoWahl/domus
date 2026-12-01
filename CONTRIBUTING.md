# Como contribuir com o Domus

Obrigado pelo interesse. Antes de abrir um pull request, leia os pontos abaixo.

## Licença e CLA

O Domus é distribuído sob a [PolyForm Noncommercial 1.0.0](LICENSE.md): pode ser
lido, estudado e usado para fins pessoais e não comerciais. Uso comercial só com
autorização do autor.

Toda contribuição exige o aceite do [Termo de Licença de Contribuição (CLA)](CLA.md).
Você continua autor do que enviar, mas concede ao mantenedor uma licença ampla
para usar a contribuição, inclusive comercialmente. No primeiro pull request,
um robô pede que você comente:

> Li o CLA e concordo com os termos

Sem esse aceite o pull request não pode ser aceito.

## Antes de começar

- Para mudanças grandes, abra uma issue antes e combine a ideia.
- Para rodar o projeto localmente (Supabase local, dados de teste, variáveis de
  ambiente), siga o [INSTALL.md](INSTALL.md). A documentação técnica está em
  [`docs/`](docs).

## Padrões

- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/pt-br/),
  em português (`feat(calendario): ...`, `fix(menu): ...`).
- **Testes:** regra de negócio e correção de bug vêm com teste.
  - Unidade: `deno test --no-check tests/unit`
  - Funções do Supabase: `deno test --allow-env --allow-read supabase/functions/_shared/`
  - Banco: as simulações em `tests/sql/` rodam no Supabase local, dentro de
    `BEGIN … ROLLBACK`.
- **Antes do pull request:** `npm run build` e `npx eslint` nos arquivos alterados.
- **Segredos:** nunca envie chaves, tokens ou senhas. Use `.env.local`, que não
  vai para o git.

## Segurança

Encontrou uma falha de segurança? Não abra uma issue pública: use
[Security › Report a vulnerability](https://github.com/FernandoWahl/domus/security/advisories/new)
no GitHub.
