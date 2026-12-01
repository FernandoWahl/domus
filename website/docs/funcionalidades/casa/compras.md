---
title: Lista de compras
sidebar_label: Compras
sidebar_position: 3
---

# Lista de compras

Em **Casa › Compras** (`/shopping`) ficam as listas de compras da casa: várias ao mesmo tempo (mercado, farmácia, churrasco), modelos para repetir e o histórico do que foi comprado.

![Tela Listas de compras](/img/casa-compras.png)

## Tela inicial

- **Listas ativas**, com a loja e o progresso ("0 de 11 itens").
- **Modelos:** listas prontas para repetir, com **Usar** e **Editar**.
- **Concluídas:** histórico por loja, com o total pago e **Repetir**.
- **Nova lista:** nome, loja, orçamento e evento da agenda (todos opcionais). Pode começar vazia, com o que sobrou da última compra na mesma loja, ou a partir de um modelo.

## Lista aberta

![Lista de compras aberta](/img/casa-lista.png)

- **Adicionar item:** o campo sugere itens do estoque enquanto você digita. "2 kg arroz", "leite x4" e "iogurte (sem açúcar)" já separam quantidade, unidade e observação. Item repetido soma a quantidade.
- **Código de barras:** o ícone ao lado do campo adiciona pelo EAN.
- **Seções do mercado:** os itens são agrupados pelas categorias de estoque.
- **Resumo:** itens marcados, total previsto (pelo último preço conhecido) e quanto já está no carrinho.
- **Sugestões:** itens acabando, vencendo, que você costuma comprar, e eventos da agenda que pedem compra (churrasco, festa).
- **Pedir ao Cato:** "o que falta pra fazer lasanha?". Ele responde no chat e pode pôr os itens na lista.
- **Tempo real:** o que outra pessoa marca aparece na hora, com o aviso de quem está comprando.

## Modo mercado

Para usar no celular, dentro do mercado (`/shopping/:id/market`).

![Modo mercado](/img/casa-modo-mercado.png)

- Letra grande, itens marcados descem e a tela não apaga.
- **Funciona sem internet:** as marcações ficam guardadas no aparelho e sobem quando a conexão volta.
- Ao marcar, pergunta (opcionalmente) o preço pago, a quantidade e a validade, e mostra se ficou mais caro ou mais barato que da última vez. A pergunta pode ser desligada.
- **Código de barras:** produto da lista é marcado; produto fora da lista é adicionado e marcado.

## Concluir a compra

- Os itens marcados **entram no estoque** como lote novo, com quantidade, preço, validade e local, e o preço vai para o histórico.
- Um item livre pode virar item novo do estoque.
- Os não comprados ficam para a próxima lista da mesma loja, vão para outra lista ou são descartados.
- Dá para salvar a lista como modelo.

Concluir a compra **não lança despesa**. O pagamento continua sendo registrado em Lançamentos ou no cartão.

## Pelo Cato e pelo Telegram

"Põe leite e pão na lista", "marca o arroz", "monta a lista pro churrasco": o Cato adiciona e marca itens na hora e propõe listas novas para você confirmar. Funciona por texto e por áudio no Telegram. Com o Domus instalado no celular, dá para compartilhar a foto de uma lista de papel com o Domus e pedir ao Cato que crie a lista.

Listas de compras são liberadas para todos os papéis, inclusive o visualizador.
