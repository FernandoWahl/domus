# Receitas (Casa › Cozinha) — plano de desenvolvimento

> Proposta de 08/11/2026 (web 2.48.1). Mockups: canvas "Domus Receitas" (claude.ai/artifact/R4dwoTunsj93YtxaRggNNC) — 10 telas: menu, web, mobile e IAs conectadas.
>
> **Versão 1 sem Estoque** (decisão de 08/11/2026): receitas não leem nem gravam nada do Estoque. Nada de "tem em casa / falta", filtro "dá pra fazer com o estoque" nem baixa ao cozinhar. Os mockups já refletem a v1; esses elementos ficam pra [Fase 7](#fase-7--evoluções-priorizar-depois).

## Objetivo

Guardar receitas que hoje se perdem em conversas com IAs (Gemini, ChatGPT, Claude) e no Cato. A receita é catalogada (proteína, ingredientes principais, tipo, tempo, tags), recebe nota de 1 a 5 e foto, e pode mandar ingredientes escolhidos pra uma lista de **Compras**. Disponível em quatro portas, todas sobre as mesmas regras de backend:

1. Tela **Casa › Cozinha** (web e app).
2. **Cato** (chat web, app nativo, Telegram).
3. **MCP** (claude.ai e qualquer IA conectada), com card visual quando o cliente suporta e texto de reserva.
4. **Colar texto / link** vindo de fora.

Nome no menu: **Cozinha**, sub-aba de Casa entre Estoque e Compras. "Receitas" já significa entrada de dinheiro em Lançamentos.

## Princípios

- **Backend primeiro.** Banco + RPCs + tools do Cato/MCP antes de qualquer tela. A tela só consome o que o Cato e o MCP já usam.
- **Uma regra, um lugar.** Busca e catalogação ficam em RPC/`_shared`; web, app, Cato e MCP não reimplementam.
- **Padrão do projeto.** Tools do Cato em `_shared/cato-core.ts` (`propose_*` + commit handler). O MCP deriva sozinho (`buildMcpTools` em `_shared/mcp-server.ts`: `propose_save_recipe` vira `save_recipe`, grava na hora).
- **Receita é "casa".** Visualizador pode consultar, salvar e dar nota (entra em `VIEWER_TOOLS`/`VIEWER_ACTIONS` de `_shared/cato-roles.ts`), igual estoque e compras.
- **Independente do Estoque na v1.** Nenhuma FK, RPC ou tool de receita toca `estoque_*`. O formato do ingrediente já é estruturado (qtd, unidade, nome) pra permitir o vínculo depois sem migrar dados.
- **IA opcional.** Tudo funciona sem chave de IA (salvar manual, buscar, filtrar). IA entra em gerar, ler texto colado e catalogar, gateada por `_shared/openrouter.ts`.

---

## Fase 0 — Contrato e decisões (curta, sem código de produção)

**Entregas**
- Vocabulário fechado (enums em texto + check):
  - `protein`: frango, carne, porco, peixe, frutos_do_mar, ovos, vegetariano, vegano, outro.
  - `meal_type`: cafe_da_manha, prato_principal, acompanhamento, lanche, sobremesa, bebida, molho.
  - `difficulty`: facil, media, dificil.
- Formato de ingrediente: `{ qty numeric?, unit text?, name text, note text? }` — unidades reaproveitam `_shared/units.ts`.
- Contrato JSON das 7 tools (entrada/saída), já com o bloco `card` que a Fase 4 vai renderizar.
- Spike curto: o claude.ai (e outros clientes que você usa) renderiza UI de MCP (MCP Apps / `structuredContent`)? Resultado decide o escopo da Fase 4.

**Aceite:** contrato revisado e aprovado; nenhuma migration aplicada.

---

## Fase 1 — Banco (Supabase)

> **Status (08/11/2026):** implementada (na `main`, ainda sem commit) — `20261108224456_recipes.sql` + `tests/sql/recipes_simulation.sql` (62 casos ok no banco local). **Produção:** aplicada em 08/11/2026 como `20261108224456_recipes` + `20261108224525_recipes_hardening` (search_path fixo e gatilhos sem EXECUTE pra anon/authenticated, apontados pelo linter).

Migration `supabase/migrations/20261108224456_recipes.sql`.

**Tabelas** (todas com `workspace_id`, RLS por `is_workspace_member`, `created_by`, `created_at`, `updated_at` com trigger):

| Tabela | Campos principais |
|---|---|
| `recipes` | `title`, `description`, `servings`, `total_minutes`, `difficulty`, `protein`, `meal_type`, `cuisine`, `main_ingredients text[]`, `tags text[]`, `equipment text[]`, `rating smallint check 1..5 null`, `notes`, `source` (`manual`/`cato`/`mcp`/`paste`/`link`), `source_url`, `photo_path`, `cooked_count`, `last_cooked_at`, `search_tsv tsvector` (gerado) |
| `recipe_ingredients` | `recipe_id`, `position`, `qty`, `unit`, `name`, `name_norm`, `note` |
| `recipe_steps` | `recipe_id`, `position`, `text`, `minutes null` |
| `recipe_cook_log` | `recipe_id`, `cooked_at`, `rating`, `user_id` |

**Índices:** GIN em `search_tsv` (config `portuguese` + unaccent; entra título, ingredientes, tags), GIN em `main_ingredients` e `tags`, btree `(workspace_id, protein)`, `(workspace_id, rating)`.

**Storage:** bucket privado `recipe-photos`, policies no molde de `20260911030000_add_estoque_storage.sql` (caminho `<workspace_id>/<recipe_id>.<ext>`).

**RPCs** (`security invoker`, binds, sem `select *`):
- `upsert_recipe_complete(p_recipe jsonb)` — receita + ingredientes + passos atômico; recalcula `name_norm`.
- `search_recipes(p_workspace_id, p_query, p_protein, p_main_ingredients, p_meal_type, p_max_minutes, p_min_rating, p_tags, p_never_cooked, p_sort, p_limit, p_offset)`.
- `get_recipe(p_recipe_id, p_servings)` — receita com quantidades escaladas pelas porções pedidas.
- `log_recipe_cooked(p_recipe_id, p_rating)` — grava log, atualiza `cooked_count`/`last_cooked_at`/`rating`. Não mexe em estoque.
- `add_recipe_ingredients_to_shopping(p_recipe_id, p_list_id, p_ingredient_ids, p_servings)` — insere os ingredientes **escolhidos** em `shopping_list_items` como itens livres (sem `estoque_item_id`), sem duplicar o que já está na lista pelo nome.

**Testes:** `tests/sql/recipes_simulation.sql` (padrão das outras simulações): CRUD, RLS entre workspaces, busca por cada filtro, escala de porções, log de "fiz hoje", ingredientes pra lista sem duplicar, `rating` fora de 1..5 rejeitado, e **nenhuma linha nova em `estoque_*`** depois de toda a simulação.

**Aceite:** simulação verde local; advisors do Supabase sem alerta novo; RLS confirmada.

**Impacto:** só tabelas novas; `shopping_list_items` recebe itens livres pelo mesmo formato que o Cato já usa (`add_shopping_items`). Estoque intocado. Sem quebra de retrocompatibilidade.

---

## Fase 2 — Domínio compartilhado e IA (Edge Functions)

> **Status (08/11/2026):** implementada (na `main`, sem commit) — `_shared/recipes.ts` (inclui leitura de texto colado **sem IA** por seções, usada como fallback), `_shared/ai-recipes.ts`, `recipe-ai/index.ts`. Testes Deno verdes. `recipe-ai` ainda não foi chamada via HTTP (fica pra Fase 5, com a tela).

- `_shared/recipes.ts` — normalização (título, ingredientes, unidades), validação do payload de `save_recipe`, montagem do texto de reserva e do bloco `card`. Testes Deno (`recipes.test.ts`).
- `_shared/ai-recipes.ts` — três usos, todos em lote único e com fallback sem IA:
  - **catalogar**: preenche `protein`, `main_ingredients`, `meal_type`, `tags` quando faltam (🟢 free);
  - **ler texto colado** (Gemini/ChatGPT/site) → payload estruturado (🟢);
  - **gerar 3 ideias** a partir do pedido e das restrições informadas (tempo, porções, equipamento, dieta). Não consulta o estoque (🟢/🟡).
- Edge Function `recipe-ai` (ações `parse_text`, `catalog`, `generate`), log em `ai_usage_log`.

**Aceite:** testes Deno verdes com respostas de IA mockadas; sem chave de IA, `catalog` devolve vazio e `parse_text` devolve erro claro (nunca inventa).

---

> **Decisão (08/11/2026):** texto colado é lido **só pela IA** — a leitura "por seções" sem IA foi removida (não servia). `parse_text` e `generate` usam a tarefa `chat` (modelo de conversa do espaço; plano B OpenRouter), até 110s por tentativa e 135s no total (`budgetMs` no `ai-client`). O "Copiar modelo" segue existindo pra outra IA gerar a receita completa.

## Fase 3 — Tools do Cato e do MCP

> **Status (08/11/2026):** implementada (na `main`, sem commit) — `_shared/cato-recipes.ts` ligado em `cato-core.ts`, `cato-roles.ts` (Visualizador liberado) e MCP (derivação automática). Lookup por `recipe_id` ou `recipe_name`; `propose_update_recipe` renomeia com `new_title`. E2E local pelo `callTool` do MCP: 14/14 ok, nenhum movimento de estoque.

Em `_shared/cato-core.ts` (+ prompt):

| Cato | MCP (derivado) | Tipo |
|---|---|---|
| `search_recipes` | `search_recipes` | leitura |
| `get_recipe` | `get_recipe` | leitura |
| `propose_save_recipe` | `save_recipe` | grava |
| `propose_update_recipe` (nota, anotações, tags, campos) | `update_recipe` | grava |
| `propose_log_cooked` | `log_cooked` | grava |
| `propose_add_recipe_to_shopping` (ingredientes escolhidos ou todos) | `add_recipe_to_shopping` | grava |
| `propose_delete_recipe` | `delete_recipe` | grava (destrutiva) |

- Executors chamam as RPCs da Fase 1; `propose_save_recipe` chama `catalog` da Fase 2 quando faltar catalogação.
- Prompt do Cato: quando der receita, oferecer "Salvar receita"; "já tenho essa?" → `search_recipes`; **não** usar ferramentas de estoque ao sugerir ou salvar receita nesta versão.
- `cato-roles.ts`: todas entram em `VIEWER_TOOLS`/`VIEWER_ACTIONS` (casa).
- Resposta em texto curto + link `…/kitchen/recipes/<id>` (reserva que já serve MCP e Telegram).
- Telegram ganha de graça (mesmo core). Opcional: comando `/receitas`.

**Testes:** `cato-core.test.ts` (executors com Supabase mock), `mcp-server.test.ts` (nomes, `readOnlyHint`/`destructiveHint` das novas tools), `cato-roles.test.ts` (Visualizador liberado).

**Aceite:** pelo conector do claude.ai: buscar, salvar texto colado com nota, mandar ingredientes pra Compras — tudo funcionando só com texto.

---

## Fase 4 — Cards

> **Status (08/11/2026):** feita no **Cato web** (na `main`, sem commit) — `search_recipes`/`get_recipe` devolvem `ui_block` `recipes` (`recipesBlock` em `cato-recipes.ts`), desenhado por `src/components/chat/CatoRecipes.vue` no Chat e no Spotlight; o MCP tira `ui_block` do texto (`withoutUiBlock` em `mcp-server.ts`). Propostas (`propose_*`) já usam o `card` existente. **Pendente:** card visual no MCP (MCP Apps / `structuredContent`) — falta o spike no claude.ai; até lá o MCP responde em texto. App nativo ignora `ui_block` (só lê o card da proposta), sem quebra.

- **Cato (web e app):** novo tipo no `render_card` (ou `render_recipe`) com foto, nota, tempo, porções e botões Salvar / Abrir / Ingredientes pra Compras. Web: componente em `src/components/chat`. App: widget nativo no Cato Flutter.
- **MCP:** conforme spike da Fase 0:
  - cliente com suporte → `structuredContent` + recurso de UI (`ui://domus/recipe-card`, `recipe-list`, `recipe-saved`, `shopping-added`) no estilo do Domus;
  - sem suporte → mantém o texto da Fase 3 (nada muda).
- `ToolResult` do `mcp-server.ts` passa a aceitar `structuredContent`/`_meta` sem quebrar os clientes atuais.

**Aceite:** card aparece no Cato web/app; no MCP aparece onde o cliente suporta e cai pro texto onde não.

---

## Fase 5 — Web (Vue)

> **Status (08/11/2026):** feita (na `main`, sem commit). Rotas `/kitchen/recipes`, `/new`, `/:id`, `/:id/edit`; aba **Cozinha** em Casa (`sections.ts`). Telas `views/Kitchen/Recipes.vue`, `RecipeDetail.vue`, `RecipeEditor.vue`; `components/kitchen/StarRating.vue`, `RecipeCard.vue`; `composables/useRecipes.ts`; `utils/recipeFilters.ts`, `recipeDraft.ts`, `imageResize.ts` e `utils/recipes.ts` (**espelho** de `_shared/recipes.ts`, conferido por `tests/unit/recipesMirror.test.ts`). Aba "Link" do editor ficou pra Fase 7. Verificado no app local com Playwright (desktop 1440 e celular 390): 19/19 — busca, filtros na URL, nota, porções, Compras, "Fiz hoje", anotações, colar texto sem IA, salvar, editar, sem rolagem horizontal.

- Rota `/kitchen/recipes` (+ `/:id`, `/new`), aba **Cozinha** em `src/navigation/sections.ts` (Casa: Estoque, Cozinha, Compras, Streaming).
- Views: `Recipes.vue` (biblioteca + filtros: proteína, tipo, tempo, equipamento, nota, "nunca fiz", ingrediente principal), `RecipeDetail.vue` (nota clicável, porções, ingredientes com checkbox pra mandar à lista, preparo, anotações, histórico), `RecipeNew.vue` (Pedir ao Cato / Colar texto / Link / Manual).
- `composables/useRecipes.ts` (busca com debounce, filtros na URL), upload de foto no bucket, `v-role` respeitando papéis.
- Testes: unit dos composables + Robot da jornada salvar → buscar → avaliar.

**Aceite:** jornada completa no desktop e no PWA no celular; filtros na URL; WCAG AA (alvos 44px, estrelas com rótulo).

---

## Fase 6 — App Android (Flutter)

> **Status (08/11/2026):** feita (app 1.6.0+10, web 2.50.0), no padrão do app — casco nativo + WebView, sem telas Flutter duplicando o web:
> - sub-aba **Cozinha** em Casa (`shell_screen.dart`), título do header acompanhando Receita / Nova receita / Editar receita;
> - **botão voltar do Android corrigido no app todo** (`lib/utils/nav_paths.dart › decideBack`): volta no histórico do web quando ele foi mais fundo dentro da aba (lista → receita → editar, lista de compras → detalhe), volta pra raiz quando a tela filha foi aberta pelo nativo (link do Cato, push), e só depois cai no Início/sai;
> - foto: `<input capture>` abre a **câmera nativa** (`main.dart › setOnShowFileSelector`), botão "Fotografar" no celular (web) + galeria;
> - Cato nativo mostra o bloco `recipes` (busca/abrir) como lista tocável que abre a receita na Cozinha (só aceita caminho `/kitchen/recipes/...`).
> Testes: `flutter analyze` limpo, `flutter test` 36/36 (`test/nav_paths_test.dart`, `test/cato_recipes_block_test.dart`).

- Sub-aba **Cozinha** em `lib/screens/shell_screen.dart` (repositório `domus-app`) (Casa).
- Telas: lista, detalhe (botão "Fiz hoje" fixo), painel "Salvar receita" (foto pela câmera, catalogação, nota).
- Cato nativo: card de receita com "Salvar receita".
- Offline: leitura do que já foi aberto (cache), escrita exige conexão nesta fase.

**Aceite:** salvar do Cato no app, tirar foto, dar nota e achar pela busca.

---

## Fase 7 — Evoluções (priorizar depois)

1. **Integração com o Estoque** (fora da v1) — vínculo opcional `recipe_ingredients.estoque_item_id`, status "tem em casa / falta", filtro "dá pra fazer com o estoque", faltantes automáticos pra Compras, ideias do Cato priorizando o que vence, baixa no estoque ao cozinhar. Entra como colunas/RPCs novas, sem migrar receitas existentes.
2. **Cozinhar agora** — modo passo a passo com tela acesa e timers por passo; ao terminar: nota (`log_cooked`).
3. **Importar por link** — buscar a página e ler `schema.org/Recipe` (JSON-LD), sem IA; IA só quando não houver.
4. **Cardápio da semana** — segunda aba da Cozinha; ingredientes da semana vão juntos pra lista.
5. **Sugestão no resumo do Telegram** ("faz tempo que não faz: …").
6. **Custo da receita** a partir de `estoque_price_history` (depende do item 1).

---

## Ordem e versões

| Fase | Entrega | Versão sugerida |
|---|---|---|
| 0 | Contrato + spike de cards no MCP | — |
| 1 | Banco, RPCs, storage | 2.49.0 |
| 2 | `_shared/recipes.ts`, `recipe-ai` | 2.49.x |
| 3 | Tools Cato/MCP (texto) — **já útil**: salvar do claude.ai e do Telegram | 2.50.0 |
| 4 | Cards no Cato e no MCP | 2.51.0 |
| 5 | Web Cozinha | 2.52.0 |
| 6 | App Cozinha | app +1 minor |
| 7 | Evoluções (Estoque primeiro) | a definir |

A partir da Fase 3 o problema principal (perder receita) já está resolvido, mesmo antes das telas.

## Riscos

- **Suporte a UI no MCP** varia por cliente. Mitigação: texto de reserva sempre presente.
- **Texto colado bagunçado** gera receita errada. Mitigação: prévia editável antes de salvar (web/app); no MCP a própria IA estrutura os campos.
- **Lista de compras com nomes livres** ("pimentão vermelho" pode não casar com item já existente na lista). Mitigação: deduplicação por nome normalizado; vínculo com estoque vem na Fase 7.
- **Custo de IA** em gerar ideias. Mitigação: gateado pela chave do workspace, 1 chamada por pedido, relatório de uso existente.
