# Lista de compras

Casa › **Compras** (`/shopping`), ao lado do Estoque. Mockups aprovados: artifact "Domus — Lista de compras".

## O que faz

- **Várias listas** ativas ao mesmo tempo (mercado, farmácia, churrasco…), cada uma com loja opcional, orçamento opcional e evento da agenda opcional.
- **Item livre ou do estoque.** O campo de adicionar sugere itens do estoque enquanto digita; Enter sem escolher grava o texto livre. Nome igual a um item do estoque vincula sozinho.
  - "2 kg arroz", "leite x4", "coca 2", "iogurte (sem açúcar)" já separam quantidade, unidade e observação (`src/utils/shoppingParse.ts`). Número com unidade no fim ("Arroz 5kg") é tamanho do produto e fica no nome.
  - Quantidade, unidade, observação e seção são opcionais.
- **Sem duplicata:** adicionar um item que já está na lista (ainda não marcado) soma a quantidade; com unidades diferentes não soma e só avisa.
- **Seções do mercado** = categorias de estoque (`categories.type = 'estoque'`). Item do estoque herda a categoria dele.
- **Preço previsto** por item: último preço conhecido (histórico do estoque ou a última compra do mesmo item numa lista concluída). Resumo mostra previsto, já no carrinho e o orçamento ligado (gasto + previsto × limite).
- **Tempo real:** marcações de outros membros aparecem na hora; "Ana está comprando agora" via presence do Supabase Realtime.
- **Modo mercado** (`/shopping/:id/market`): letra grande, marcados descem, tela não apaga (Screen Wake Lock), funciona sem internet — marcações vão pra uma fila no aparelho (`useShoppingOffline`) e a última versão da lista fica guardada.
- **Ao marcar** (modo mercado): pergunta preço pago, quantidade e validade — tudo opcional, com "Pular" e opção de desligar a pergunta (preferência por aparelho). Mostra se ficou mais caro ou mais barato que da última vez.
- **Código de barras:** produto na lista → marca; fora da lista → adiciona e marca (nome do estoque pelo EAN, ou do Open Food Facts via `estoque-product-lookup`).
- **Sugestões** (`shopping_suggestions`): acabando (abaixo do mínimo), vencendo (até 3 dias), costuma comprar (≥ 3 compras, intervalo médio de 3 a 90 dias e já passou ~90% dele) e agenda (evento nos próximos 7 dias com cara de compra — churrasco, festa, aniversário, jantar… — que ainda não tem lista; o botão pede ao Cato).
- **Concluir compra** (`/shopping/:id/complete`):
  - itens marcados entram no estoque como lote novo (quantidade, preço, validade, local); o preço vai pro histórico de preços;
  - item livre pode virar item novo no estoque;
  - não comprados: ficam pra próxima lista da mesma loja ("O que ficou da última"), vão pra outra lista ativa, ou são descartados;
  - opcional: salvar como modelo.
  - **Não lança despesa** — o lançamento continua manual/cartão.
- **Modelos** e **histórico por loja**: modelos (`is_template`) aparecem em "Modelos" e podem ser usados pra criar lista; concluídas têm filtro por loja e "Repetir".

## Telegram, Cato e MCP

Ferramentas do Cato (`supabase/functions/_shared/cato-shopping.ts`), valem no app, no Telegram (texto e áudio — o áudio já é transcrito pelo webhook) e no MCP:

| Ferramenta | O que faz | Confirmação |
|---|---|---|
| `list_shopping_lists` | Listas ativas com quantos itens faltam; com `list_name`, os itens | — (leitura) |
| `add_shopping_items` | Adiciona (soma duplicata). Sem lista: a ativa mais recente; sem nenhuma, cria "Compras" | grava na hora |
| `check_shopping_items` | Marca/desmarca pelo nome; avisa ambíguo e não achado | grava na hora |
| `propose_create_shopping_list` | Lista nova com vários itens ("monta a lista pro churrasco") | pede confirmar |

**Foto da lista de papel pelo celular:** com o Domus instalado (PWA), "Compartilhar → Domus" numa foto ou PDF abre o chat do Cato com o anexo pronto (`share_target` no `public/manifest.webmanifest`, tratado em `src/sw.ts` e lido por `Chat.vue` via `takeSharedPayload`). A pessoa escreve o pedido ("cria uma lista com isso") e envia; o Cato lê a imagem e propõe a lista.

O contexto do Cato inclui as listas ativas e quantos itens faltam. Itens vindos do Telegram ficam com origem `telegram`; do Cato no app, `cato`; do MCP, `mcp`.

## Banco

Migration `20260929030000_shopping_lists.sql`:

- `shopping_stores (workspace_id, name)` — único por espaço, sem diferenciar maiúsculas.
- `shopping_lists (workspace_id, name, store_id, status active|completed, is_template, budget_id, calendar_event_id, total_paid, completed_at…)`.
- `shopping_list_items (list_id, workspace_id, name, estoque_item_id, category_id, quantity, unit, note, checked, checked_by, checked_at, unit_price, bought_quantity, expiration_date, carry_pending, source, position…)`.
  - Gatilho `shopping_item_guard`: espaço do item = espaço da lista; vínculos do mesmo espaço; quem/quando marcou.
  - `replica identity full` + publicação `supabase_realtime`.
- RLS: membros do espaço nas três tabelas.
- RPCs (`authenticated` e `service_role`, nunca `anon`): `shopping_add_item`, `shopping_create_list` (vazia / sobras da loja / cópia de modelo ou lista; + sugestões), `shopping_suggestions`, `shopping_price_estimates`, `shopping_complete`.

## Testes

- `tests/sql/shopping_lists_simulation.sql` — 21 cenários (duplicata, vínculo, sugestões dos 4 tipos, preço previsto, marcar, concluir com estoque/item novo/total/sobras/modelo, sobras na próxima lista, cópia de modelo, isolamento).
- `supabase/functions/_shared/cato-shopping.test.ts` — ferramentas do Cato.
- `tests/unit/shoppingParse.test.ts` — parser do campo de adicionar (`deno test tests/unit/`).
